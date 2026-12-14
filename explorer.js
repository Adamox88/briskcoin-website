/**
 * Briskcoin (BKC) Explorer Frontend
 * - Connects automatically to live explorer-server.js (/api/*) or BRISKCOIN_CONFIG.explorerApiUrl
 * - Falls back cleanly to Briskcoin Mainnet Preview Mode when opened statically without a backend
 */
(function () {
  "use strict";

  const cfg = window.BRISKCOIN_CONFIG || { links: {}, explorerApiUrl: "" };
  const API_BASE = (() => {
    if (cfg.explorerApiUrl && cfg.explorerApiUrl.trim()) {
      return cfg.explorerApiUrl.trim().replace(/\/+$/, "");
    }
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      return "";
    }
    return null; // file:// static open -> preview mode
  })();

  let isLiveMode = false;
  let currentOffset = 0;
  let currentLimit = 10;
  let autoRefreshTimer = null;
  let autoRefreshEnabled = true;

  /* =========================================================
     REALISTIC BRISKCOIN MAINNET PREVIEW DATA (Static fallback)
     ========================================================= */
  function buildPreviewData() {
    const nowSec = Math.floor(Date.now() / 1000);
    const tipHeight = 1447380;
    const pools = [
      { name: "TheSatoshiPool", isPool: true, address: "" },
      { name: "TheSatoshiPool", isPool: true, address: "" },
      { name: "B7kQ4m...9vXp2a", isPool: false, address: "B7kQ4mExamplePreviewAddress9vXp2a" },
      { name: "Solopool", isPool: true, address: "" },
      { name: "Bitaxe", isPool: true, address: "" },
      { name: "TheSatoshiPool", isPool: true, address: "" },
      { name: "TheSatoshiPool", isPool: true, address: "" },
      { name: "Miningcore", isPool: true, address: "" },
      { name: "TheSatoshiPool", isPool: true, address: "" },
      { name: "TheSatoshiPool", isPool: true, address: "" }
    ];

    const blocks = [];
    let t = nowSec - 42;
    const ttms = [28, 34, 19, 41, 22, 31, 64, 18, 27, 36];
    for (let i = 0; i < 10; i++) {
      const h = tipHeight - i;
      const ttm = ttms[i % ttms.length];
      const txCount = i === 6 ? 2 : 1;
      const hashHex = ("0000000000000" + h.toString(16).padStart(8, "0")).padEnd(64, "a5c39f1e2d");
      blocks.push({
        height: h,
        hash: hashHex,
        time: t,
        ttm,
        miner: pools[i % pools.length],
        txCount,
        volume: txCount === 2 ? 15.0 : 5.0,
        feeRates: txCount === 2 ? [1, 1, 1] : [0, 0, 0],
        totalFees: txCount === 2 ? 0.0001 : 0,
        pctFull: 0,
        size: txCount === 2 ? 512 : 268,
        weight: txCount === 2 ? 1720 : 964,
        difficulty: 2450.18
      });
      t -= ttm;
    }

    return {
      summary: {
        mode: "preview",
        chain: "main",
        blocks: tipHeight,
        headers: tipHeight,
        difficulty: 2450.18,
        diffDeltaPct: 1.42,
        blocksToRetarget: 120 - (tipHeight % 120),
        retargetInterval: 120,
        hashrate7d: 3.6e11,
        hashrate24h: 3.8e11,
        maxSupply: 35000000,
        circulatingSupply: 15736850,
        supplyPct: 44.96,
        blockReward: 5,
        mempool: { size: 0, bytes: 0, totalFee: 0, minFeeSatVb: 1 },
        nextBlock: { minSatVb: 1, medSatVb: 1, highSatVb: 1, txCount: 0, pctFull: 0, totalFee: 0 },
        node: { subversion: "/BriskcoinCore:2.0.0/", connections: 0 }
      },
      blocks
    };
  }

  /* =========================================================
     FORMATTERS
     ========================================================= */
  function fmtInt(n) {
    return Number(n || 0).toLocaleString("en-US");
  }

  function fmtHashrate(hps) {
    const v = Number(hps || 0);
    if (v >= 1e15) return `${(v / 1e15).toFixed(2)} PH/s`;
    if (v >= 1e12) return `${(v / 1e12).toFixed(2)} TH/s`;
    if (v >= 1e9) return `${(v / 1e9).toFixed(2)} GH/s`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)} MH/s`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(2)} kH/s`;
    return `${v.toFixed(0)} H/s`;
  }

  function fmtDifficulty(d) {
    const v = Number(d || 0);
    if (v >= 1e6) {
      const exp = Math.floor(Math.log10(v));
      const mant = (v / Math.pow(10, exp)).toFixed(3);
      return `${mant} × 10<sup>${exp}</sup>`;
    }
    if (v >= 1000) return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return v.toFixed(4);
  }

  function fmtBytes(b) {
    const v = Number(b || 0);
    if (v >= 1e6) return `${(v / 1e6).toFixed(2)} MB`;
    if (v >= 1e3) return `${(v / 1e3).toFixed(1)} kB`;
    return `${v} B`;
  }

  function fmtUtcTime(unixSec) {
    const d = new Date(unixSec * 1000);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
  }

  function fmtUtcFull(unixSec) {
    return new Date(unixSec * 1000).toISOString().replace("T", " ").replace(".000Z", " UTC");
  }

  function fmtAge(unixSec) {
    const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
    if (diff < 60) return `${diff}s`;
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    return `${Math.floor(diff / 86400)}d`;
  }

  function fmtTtm(sec) {
    if (sec == null) return "—";
    const m = Math.floor(sec / 60);
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function shortAddr(str) {
    if (!str || str.length <= 16) return str || "Unknown";
    return `${str.slice(0, 7)}...${str.slice(-6)}`;
  }

  function escHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById("exp-toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  async function apiGet(path) {
    if (API_BASE === null) throw new Error("OFFLINE_FILE_MODE");
    const res = await fetch(`${API_BASE}${path}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  /* =========================================================
     RENDER SUMMARY & BLOCKS TABLE
     ========================================================= */
  function renderSummary(s) {
    const pill = document.getElementById("mode-pill");
    if (pill) {
      if (s.mode === "live") {
        let txIdxTxt = "";
        if (s.node && s.node.txindex) {
          if (s.node.txindex.synced) {
            txIdxTxt = " · TxIndex 100%";
          } else if (s.blocks > 0) {
            const pct = Math.min(99, Math.floor((s.node.txindex.bestHeight / s.blocks) * 100));
            txIdxTxt = ` · TxIndex syncing ${pct}%`;
          }
        }
        pill.className = "mode-pill mode-pill--live";
        pill.textContent = `● Live Node · Height ${fmtInt(s.blocks)}${txIdxTxt}`;
      } else {
        pill.className = "mode-pill mode-pill--preview";
        pill.textContent = "Preview Mode (Start local RPC server for live data)";
      }
    }

    const previewNotice = document.getElementById("preview-notice");
    if (previewNotice) {
      previewNotice.style.display = s.mode === "live" ? "none" : "block";
    }

    // 7D Hashrate
    const hrDelta = s.hashrate7d > 0 && s.hashrate24h > 0
      ? Number((((s.hashrate24h / s.hashrate7d) - 1) * 100).toFixed(2))
      : null;
    const hrDeltaHtml = hrDelta != null
      ? ` <span class="${hrDelta >= 0 ? "txt-green" : "txt-red"}">(${hrDelta >= 0 ? "+" : ""}${hrDelta}%)</span>`
      : "";
    document.getElementById("m-hashrate").innerHTML = `${fmtHashrate(s.hashrate7d)}${hrDeltaHtml}`;

    // Difficulty
    const dDelta = s.diffDeltaPct;
    const dDeltaHtml = dDelta != null
      ? ` <span class="${dDelta >= 0 ? "txt-green" : "txt-red"}">(${dDelta >= 0 ? "+" : ""}${dDelta}%)</span>`
      : "";
    document.getElementById("m-difficulty").innerHTML = `<span class="underline-dot">${fmtDifficulty(s.difficulty)}</span>${dDeltaHtml}`;

    // Difficulty Delta / Retarget
    document.getElementById("m-diff-delta").innerHTML =
      `⏳ <span class="txt-cyan">${s.blocksToRetarget}</span> / ${s.retargetInterval} blks`;

    // Max Supply / Circulation
    document.getElementById("m-supply").innerHTML =
      `${fmtInt(s.maxSupply)} / ${fmtInt(s.circulatingSupply)} <span class="txt-muted">(${s.supplyPct}%)</span>`;

    // Mempool
    const mp = s.mempool || { size: 0, bytes: 0, totalFee: 0 };
    document.getElementById("m-mempool").innerHTML =
      `<span class="txt-green">${fmtInt(mp.size)} tx</span> / <span class="underline-dot">${fmtBytes(mp.bytes)}</span> / <span class="txt-green">Σ ${Number(mp.totalFee).toFixed(4)} BKC</span>`;

    // Next Block
    const nb = s.nextBlock || { minSatVb: 1, medSatVb: 1, highSatVb: 1, txCount: 0, pctFull: 0, totalFee: 0 };
    document.getElementById("m-nextblock-rates").innerHTML =
      `<span class="underline-dot">${nb.minSatVb}</span> / <span class="underline-dot">${nb.medSatVb}</span> / <span class="underline-dot">${nb.highSatVb}</span> sat/vB`;
    document.getElementById("m-nextblock-sub").innerHTML =
      `${fmtInt(nb.txCount)} tx / <span class="txt-blue">${nb.pctFull}%</span> / Σ ${Number(nb.totalFee).toFixed(4)} BKC`;

    // Block Reward / Network
    document.getElementById("m-reward").innerHTML = `${s.blockReward} BKC`;
    document.getElementById("m-reward-sub").textContent =
      s.mode === "live"
        ? `30s blocks · ${s.node.connections} peers · Port 8553`
        : "30s blocks · SHA-256d · Port 8553";
  }

  function renderBlocksTable(blocks, targetTbodyId) {
    const tbody = document.getElementById(targetTbodyId || "latest-blocks-body");
    if (!tbody) return;
    if (!blocks || blocks.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;color:#9aa3ad;padding:24px;">No blocks available.</td></tr>`;
      return;
    }

    tbody.innerHTML = blocks
      .map((b) => {
        const ttmClass = b.ttm != null && b.ttm <= 90 ? "ttm-fast" : "ttm-slow";
        let minerHtml = "";
        if (b.miner && b.miner.isPool) {
          minerHtml = `<span class="miner-badge miner-badge--pool" title="${escHtml(b.miner.tag || b.miner.name)}">${escHtml(b.miner.name)}</span>`;
        } else {
          const fullAddr = (b.miner && b.miner.address) || "";
          minerHtml = `<span class="miner-badge miner-badge--addr" data-copy-addr="${escHtml(fullAddr)}" title="Click to copy miner address">${escHtml(shortAddr(fullAddr))} ⧉</span>`;
        }

        const feeRatesStr = Array.isArray(b.feeRates) ? b.feeRates.join(", ") : "0, 0, 0";
        const feesStr = b.totalFees > 0 ? `${Number(b.totalFees).toFixed(4)} BKC` : "0";

        return `
          <tr>
            <td class="col-left"><a href="#block/${b.height}" class="height-link" data-open-block="${b.height}">${fmtInt(b.height)}</a></td>
            <td>${fmtUtcTime(b.time)}</td>
            <td>${fmtAge(b.time)}</td>
            <td class="${ttmClass}">${fmtTtm(b.ttm)}</td>
            <td class="col-left">${minerHtml}</td>
            <td>${fmtInt(b.txCount)}</td>
            <td>${Number(b.volume).toFixed(1)} BKC</td>
            <td>${escHtml(feeRatesStr)}</td>
            <td>${feesStr}</td>
            <td class="pct-full">${b.pctFull}</td>
          </tr>
        `;
      })
      .join("");
  }

  /* =========================================================
     VIEW SWITCHING (Overview / Browse / Block / TX / Address)
     ========================================================= */
  function showView(viewId) {
    ["view-home", "view-browse", "view-peers", "view-richlist", "view-detail"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.toggle("active", id === viewId);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function fmtUptime(sec) {
    const s = Math.max(0, Number(sec || 0));
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
    return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  }

  async function loadPeers() {
    showView("view-peers");
    const tbody = document.getElementById("peers-body");
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:#9aa3ad;">Loading live Briskcoin network peers...</td></tr>`;

    try {
      const data = await apiGet("/api/peers");
      isLiveMode = true;

      document.getElementById("pr-total").innerHTML = `<span class="txt-green">${fmtInt(data.totalPeers)}</span> active`;
      document.getElementById("pr-io").textContent = `${data.inbound} inbound · ${data.outbound} outbound`;
      document.getElementById("pr-status").innerHTML = data.synced
        ? `<span class="txt-green">● Chain Alive &amp; Synced</span>`
        : `<span class="txt-cyan">Syncing...</span>`;
      document.getElementById("pr-height").textContent = `Height #${fmtInt(data.height)} · ${data.localSubver}`;

      const verEntries = Object.entries(data.versions || {});
      document.getElementById("pr-versions").innerHTML = verEntries.length
        ? verEntries.map(([v, c]) => `<span class="miner-badge miner-badge--pool" style="margin:2px;">${escHtml(v)} × ${c}</span>`).join(" ")
        : "—";

      const seedEl = document.getElementById("pr-seed");
      if (seedEl && data.publicSeed) seedEl.textContent = data.publicSeed;

      const selfRow = `
        <tr style="background:rgba(46, 204, 113, 0.06);">
          <td class="col-left"><span class="txt-green">★</span></td>
          <td class="col-left" style="font-family:var(--exp-mono);font-size:12.5px;">${escHtml(data.publicSeed || "Community Seed Node")}</td>
          <td class="col-left"><span class="mode-pill mode-pill--live">● Online Seed</span></td>
          <td class="col-left"><span class="txt-green" style="font-family:var(--exp-mono);font-weight:600;">${escHtml(data.localSubver)}</span></td>
          <td>#${fmtInt(data.height)}</td>
          <td>0 ms</td>
          <td>Active</td>
          <td style="font-family:var(--exp-mono);font-size:12px;">Local Explorer Node</td>
        </tr>`;

      const peerRows = (data.peers || [])
        .map((p) => {
          const dirBadge = p.direction === "Inbound"
            ? `<span class="miner-badge miner-badge--pool">Inbound</span>`
            : `<span class="miner-badge miner-badge--addr" style="cursor:default;">Outbound</span>`;
          const pingTxt = p.pingMs != null ? `${p.pingMs} ms` : "—";
          const blkTxt = p.syncedBlocks != null ? `#${fmtInt(p.syncedBlocks)}` : "Syncing";
          return `
            <tr>
              <td class="col-left">${p.index}</td>
              <td class="col-left" style="font-family:var(--exp-mono);font-size:12.5px;">${escHtml(p.label)}</td>
              <td class="col-left">${dirBadge}</td>
              <td class="col-left"><span class="txt-cyan" style="font-family:var(--exp-mono);">${escHtml(p.subver)}</span></td>
              <td>${blkTxt}</td>
              <td>${pingTxt}</td>
              <td>${fmtUptime(p.uptimeSec)}</td>
              <td style="font-family:var(--exp-mono);font-size:12px;">${fmtBytes(p.sentBytes)} / ${fmtBytes(p.recvBytes)}</td>
            </tr>
          `;
        })
        .join("");

      tbody.innerHTML = selfRow + peerRows;
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:24px;color:#ffb8b8;">Could not load live peers: ${escHtml(err.message)}</td></tr>`;
    }
  }

  async function loadRichList(forceRefresh = false) {
    showView("view-richlist");
    const tbody = document.getElementById("richlist-body");
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:28px;color:#9aa3ad;">Scanning full Briskcoin UTXO set (takes ~2 seconds on first load)...</td></tr>`;

    try {
      const data = await apiGet(`/api/richlist${forceRefresh ? "?refresh=1" : ""}`);
      isLiveMode = true;

      document.getElementById("rl-addresses").textContent = fmtInt(data.totalAddresses);
      document.getElementById("rl-supply").textContent = `${Number(data.totalSupplyBkc).toLocaleString("en-US", { maximumFractionDigits: 2 })} BKC`;
      document.getElementById("rl-top10-50").innerHTML =
        `<span class="txt-cyan">${data.top10Pct}%</span> / <span class="txt-blue">${data.top50Pct}%</span>`;
      document.getElementById("rl-top100").innerHTML = `<span class="txt-green">${data.top100Pct}%</span>`;
      document.getElementById("rl-height").textContent = `Block #${fmtInt(data.height)} · ${fmtInt(data.totalUtxos)} UTXOs`;

      tbody.innerHTML = (data.top100 || [])
        .map((row) => {
          const rankClass = row.rank <= 3 ? `rank-pill rank-pill--${row.rank}` : "rank-pill";
          const barWidth = Math.min(100, Math.max(2, row.pct * 2.5));
          const isClickable = !row.address.startsWith("P2PK:");
          const addrHtml = isClickable
            ? `<a href="#addr/${encodeURIComponent(row.address)}" data-open-addr="${escHtml(row.address)}" style="font-family:var(--exp-mono);font-size:12.5px;">${escHtml(row.address)}</a>`
            : `<span style="font-family:var(--exp-mono);font-size:12.5px;color:#9aa3ad;">${escHtml(row.address)}</span>`;

          return `
            <tr>
              <td class="col-left"><span class="${rankClass}">#${row.rank}</span></td>
              <td class="col-left">${addrHtml}</td>
              <td class="txt-green" style="font-family:var(--exp-mono);font-weight:600;">${Number(row.balance).toLocaleString("en-US", { minimumFractionDigits: 4, maximumFractionDigits: 8 })} BKC</td>
              <td>
                <span class="share-bar-wrap">
                  <span>${Number(row.pct).toFixed(2)}%</span>
                  <span class="share-bar"><span class="share-bar-fill" style="width:${barWidth.toFixed(1)}%"></span></span>
                </span>
              </td>
              <td>${fmtInt(row.utxos)}</td>
            </tr>
          `;
        })
        .join("");
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:#ffb8b8;">Could not load live Top 100 Rich List: ${escHtml(err.message)}</td></tr>`;
    }
  }

  let lastApiError = "";

  async function loadHome() {
    try {
      const [summary, blkRes] = await Promise.all([
        apiGet("/api/summary"),
        apiGet("/api/blocks?limit=10&offset=0")
      ]);
      isLiveMode = true;
      lastApiError = "";
      renderSummary(summary);
      renderBlocksTable(blkRes.blocks, "latest-blocks-body");
    } catch (err) {
      isLiveMode = false;
      lastApiError = err && err.message ? err.message : String(err);
      const preview = buildPreviewData();
      renderSummary(preview.summary);
      renderBlocksTable(preview.blocks, "latest-blocks-body");
      const notice = document.getElementById("preview-notice");
      if (notice && API_BASE !== null) {
        notice.innerHTML =
          `<strong>Preview Mode:</strong> Live Explorer API (<code>${escHtml(API_BASE || window.location.origin)}</code>) unreachable right now` +
          (lastApiError ? ` (<code>${escHtml(lastApiError)}</code>)` : "") +
          `. Make sure Briskcoin Core &amp; Explorer Server are running, or open <a href="${escHtml(API_BASE)}/explorer.html" target="_blank" rel="noopener noreferrer">Direct Explorer Link</a>.`;
      }
    }
  }

  async function loadBrowse(offset = 0) {
    currentOffset = Math.max(0, offset);
    currentLimit = 20;
    showView("view-browse");
    const tbody = document.getElementById("browse-blocks-body");
    tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;padding:24px;color:#9aa3ad;">Loading blocks...</td></tr>`;

    try {
      const res = await apiGet(`/api/blocks?limit=${currentLimit}&offset=${currentOffset}`);
      renderBlocksTable(res.blocks, "browse-blocks-body");
      document.getElementById("browse-range-label").textContent =
        `Showing blocks ${fmtInt(Math.max(0, res.tipHeight - currentOffset - res.blocks.length + 1))} – ${fmtInt(res.tipHeight - currentOffset)} (Tip: ${fmtInt(res.tipHeight)})`;
      document.getElementById("btn-prev-page").disabled = currentOffset === 0;
      document.getElementById("btn-next-page").disabled = res.tipHeight - currentOffset - currentLimit <= 0;
    } catch (_) {
      const preview = buildPreviewData();
      renderBlocksTable(preview.blocks, "browse-blocks-body");
      document.getElementById("browse-range-label").textContent = "Preview Mode — Start explorer-server.js to browse all 1,447,000+ blocks.";
      document.getElementById("btn-prev-page").disabled = true;
      document.getElementById("btn-next-page").disabled = true;
    }
  }

  async function openBlock(id) {
    showView("view-detail");
    const box = document.getElementById("detail-content");
    box.innerHTML = `<div class="exp-card" style="padding:24px;text-align:center;color:#9aa3ad;">Loading block ${escHtml(id)}...</div>`;

    try {
      let b;
      try {
        b = await apiGet(`/api/block/${encodeURIComponent(id)}`);
        isLiveMode = true;
      } catch (apiErr) {
        if (API_BASE !== null && isLiveMode) throw apiErr;
        const preview = buildPreviewData();
        const found = preview.blocks.find((x) => String(x.height) === String(id) || x.hash === id) || preview.blocks[0];
        b = {
          ...found,
          confirmations: 1,
          merkleroot: "4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b",
          versionHex: "20000000",
          bits: "1c0ffff0",
          nonce: 2083236893,
          previousblockhash: null,
          nextblockhash: null,
          txs: [
            {
              txid: ("cb" + found.height.toString(16)).padEnd(64, "9f1e4c2a"),
              isCoinbase: true,
              vinCount: 1,
              voutCount: 1,
              vsize: 210,
              totalOut: 5.0,
              outputs: [{ n: 0, value: 5.0, address: found.miner.address || "TheSatoshiPool Coinbase" }]
            }
          ]
        };
      }

      const prevBtn = b.height > 0 ? `<button class="exp-btn" data-open-block="${b.height - 1}">« Block #${fmtInt(b.height - 1)}</button>` : "";
      const nextBtn = b.nextblockhash ? `<button class="exp-btn" data-open-block="${b.height + 1}">Block #${fmtInt(b.height + 1)} »</button>` : "";

      const txHtml = (b.txs || [])
        .map(
          (tx) => `
          <div class="tx-card">
            <div class="tx-head">
              <div>
                ${tx.isCoinbase ? `<span class="miner-badge miner-badge--pool" style="margin-right:8px;">Coinbase</span>` : ""}
                <a href="#tx/${tx.txid}" data-open-tx="${escHtml(tx.txid)}" data-blockhash="${escHtml(b.hash)}">${escHtml(tx.txid)}</a>
              </div>
              <div class="txt-green">${Number(tx.totalOut).toFixed(4)} BKC · ${tx.vsize} vB</div>
            </div>
            <div class="io-box">
              ${(tx.outputs || [])
                .map(
                  (o) => `
                <div class="io-row">
                  <span>#${o.n} → <a href="#addr/${encodeURIComponent(o.address)}" data-open-addr="${escHtml(o.address)}">${escHtml(o.address)}</a></span>
                  <span class="txt-green">${Number(o.value).toFixed(8)} BKC</span>
                </div>`
                )
                .join("")}
            </div>
          </div>`
        )
        .join("");

      box.innerHTML = `
        <div class="detail-header">
          <h2 class="section-heading">Block #${fmtInt(b.height)}</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${prevBtn}
            ${nextBtn}
            <button class="exp-btn exp-btn--primary" id="btn-back-home">← Overview</button>
          </div>
        </div>
        <div class="exp-card">
          <table class="kv-table">
            <tr><th>Block Hash</th><td>${escHtml(b.hash)}</td></tr>
            <tr><th>Timestamp</th><td>${fmtUtcFull(b.time)} (${fmtAge(b.time)} ago)</td></tr>
            <tr><th>Confirmations</th><td>${fmtInt(b.confirmations)}</td></tr>
            <tr><th>Miner / Pool</th><td>${escHtml(b.miner ? b.miner.name : "Unknown")}${b.miner && b.miner.address ? ` (${escHtml(b.miner.address)})` : ""}</td></tr>
            <tr><th>Transactions</th><td>${fmtInt(b.txCount)}</td></tr>
            <tr><th>Total Volume</th><td>${Number(b.volume).toFixed(4)} BKC</td></tr>
            <tr><th>Difficulty</th><td>${Number(b.difficulty).toLocaleString("en-US", { maximumFractionDigits: 4 })}</td></tr>
            <tr><th>Size / Weight</th><td>${fmtInt(b.size)} B / ${fmtInt(b.weight)} WU (${b.pctFull}% full)</td></tr>
            <tr><th>Merkle Root</th><td>${escHtml(b.merkleroot)}</td></tr>
            <tr><th>Version / Bits / Nonce</th><td>0x${escHtml(b.versionHex)} · ${escHtml(b.bits)} · ${fmtInt(b.nonce)}</td></tr>
          </table>
        </div>
        <div class="status-bar"><h3 class="section-heading">Transactions (${(b.txs || []).length})</h3></div>
        <div class="exp-card">${txHtml}</div>
      `;
    } catch (err) {
      box.innerHTML = `
        <div class="alert-error">Could not load block: ${escHtml(err.message)}</div>
        <button class="exp-btn exp-btn--primary" id="btn-back-home">← Back to Overview</button>
      `;
    }
  }

  async function openTx(txid, blockhash = "") {
    showView("view-detail");
    const box = document.getElementById("detail-content");
    box.innerHTML = `<div class="exp-card" style="padding:24px;text-align:center;color:#9aa3ad;">Loading transaction...</div>`;

    try {
      const qs = blockhash ? `?blockhash=${encodeURIComponent(blockhash)}` : "";
      const tx = await apiGet(`/api/tx/${encodeURIComponent(txid)}${qs}`);
      isLiveMode = true;
      box.innerHTML = `
        <div class="detail-header">
          <h2 class="section-heading">Transaction</h2>
          <button class="exp-btn exp-btn--primary" id="btn-back-home">← Overview</button>
        </div>
        <div class="exp-card">
          <table class="kv-table">
            <tr><th>TXID</th><td>${escHtml(tx.txid)}</td></tr>
            <tr><th>Block Hash</th><td>${tx.blockhash ? `<a href="#block/${tx.blockhash}" data-open-block="${escHtml(tx.blockhash)}">${escHtml(tx.blockhash)}</a>` : "Unconfirmed (Mempool)"}</td></tr>
            <tr><th>Confirmations</th><td>${fmtInt(tx.confirmations)}</td></tr>
            <tr><th>Timestamp</th><td>${tx.time ? fmtUtcFull(tx.time) : "Pending"}</td></tr>
            <tr><th>Size / vSize / Weight</th><td>${fmtInt(tx.size)} B / ${fmtInt(tx.vsize)} vB / ${fmtInt(tx.weight)} WU</td></tr>
            <tr><th>Total Output</th><td class="txt-green">${Number(tx.totalOut).toFixed(8)} BKC</td></tr>
          </table>
        </div>
        <div class="exp-card" style="padding:16px;">
          <div class="tx-io">
            <div>
              <div class="metric-label" style="text-align:left;">Inputs (${tx.inputs.length})</div>
              <div class="io-box">
                ${tx.inputs
                  .map((i) =>
                    i.coinbase
                      ? `<div class="io-row"><span class="txt-cyan">Coinbase (Newly Mined BKC)</span></div>`
                      : `<div class="io-row"><span><a href="#tx/${i.txid}" data-open-tx="${escHtml(i.txid)}">${escHtml(shortAddr(i.txid))}</a> : #${i.vout}</span></div>`
                  )
                  .join("")}
              </div>
            </div>
            <div>
              <div class="metric-label" style="text-align:left;">Outputs (${tx.outputs.length})</div>
              <div class="io-box">
                ${tx.outputs
                  .map(
                    (o) => `
                  <div class="io-row">
                    <span>#${o.n} <a href="#addr/${encodeURIComponent(o.address)}" data-open-addr="${escHtml(o.address)}">${escHtml(o.address)}</a></span>
                    <span class="txt-green">${Number(o.value).toFixed(8)} BKC</span>
                  </div>`
                  )
                  .join("")}
              </div>
            </div>
          </div>
        </div>
      `;
    } catch (err) {
      box.innerHTML = `
        <div class="alert-error">Transaction lookup failed: ${escHtml(err.message)}<br/><small>Tip: For searching older arbitrary TXIDs directly, add <code>txindex=1</code> to <code>briskcoin.conf</code>.</small></div>
        <button class="exp-btn exp-btn--primary" id="btn-back-home">← Back to Overview</button>
      `;
    }
  }

  async function openAddress(addr) {
    showView("view-detail");
    const box = document.getElementById("detail-content");
    box.innerHTML = `<div class="exp-card" style="padding:24px;text-align:center;color:#9aa3ad;">Scanning UTXO set for ${escHtml(addr)} (takes a few seconds)...</div>`;

    try {
      const data = await apiGet(`/api/address/${encodeURIComponent(addr)}`);
      isLiveMode = true;
      const utxoRows = (data.utxos || [])
        .map(
          (u) => `
          <tr>
            <td class="col-left"><a href="#tx/${u.txid}" data-open-tx="${escHtml(u.txid)}">${escHtml(shortAddr(u.txid))}</a> : #${u.vout}</td>
            <td><a href="#block/${u.height}" data-open-block="${u.height}">${fmtInt(u.height)}</a></td>
            <td>${u.coinbase ? "Coinbase" : "Standard"}</td>
            <td class="txt-green">${Number(u.amount).toFixed(8)} BKC</td>
          </tr>`
        )
        .join("");

      box.innerHTML = `
        <div class="detail-header">
          <h2 class="section-heading">Address</h2>
          <button class="exp-btn exp-btn--primary" id="btn-back-home">← Overview</button>
        </div>
        <div class="exp-card">
          <table class="kv-table">
            <tr><th>Address</th><td>${escHtml(data.address)}</td></tr>
            <tr><th>Confirmed Balance</th><td class="txt-green" style="font-size:16px;font-weight:700;">${Number(data.balance).toFixed(8)} BKC</td></tr>
            <tr><th>Unspent Outputs (UTXOs)</th><td>${fmtInt(data.utxoCount)}</td></tr>
            <tr><th>Scanned at Block</th><td>#${fmtInt(data.height)}</td></tr>
          </table>
        </div>
        <div class="exp-card">
          <div class="table-wrap">
            <table class="exp-table">
              <thead>
                <tr>
                  <th class="col-left">UTXO (TXID : VOUT)</th>
                  <th>BLOCK HEIGHT</th>
                  <th>TYPE</th>
                  <th>AMOUNT</th>
                </tr>
              </thead>
              <tbody>${utxoRows || `<tr><td colspan="4" style="text-align:center;padding:20px;color:#9aa3ad;">No unspent outputs (0 BKC balance).</td></tr>`}</tbody>
            </table>
          </div>
        </div>
      `;
    } catch (err) {
      box.innerHTML = `
        <div class="alert-error">Address lookup failed: ${escHtml(err.message)}</div>
        <button class="exp-btn exp-btn--primary" id="btn-back-home">← Back to Overview</button>
      `;
    }
  }

  async function runSearch(query) {
    const q = (query || "").trim();
    if (!q) return;

    if (/^\d+$/.test(q)) {
      return openBlock(q);
    }
    if (/^[0-9a-fA-F]{64}$/.test(q)) {
      try {
        const res = await apiGet(`/api/search?q=${encodeURIComponent(q)}`);
        isLiveMode = true;
        if (res.type === "block") return openBlock(res.data.height);
        if (res.type === "tx") return openTx(res.data.txid, res.data.blockhash || "");
      } catch (err) {
        return openBlock(q);
      }
      return;
    }
    return openAddress(q);
  }

  /* =========================================================
     EVENT WIRING & DROPDOWNS
     ========================================================= */
  function bindBannerLinks() {
    const links = cfg.links || {};
    document.querySelectorAll("[data-cfg-link]").forEach((a) => {
      const k = a.getAttribute("data-cfg-link");
      const url = (links[k] || "").trim();
      if (url) {
        a.href = url;
        if (/^https?:\/\//i.test(url)) {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
      } else {
        a.href = "#";
        a.addEventListener("click", (e) => {
          e.preventDefault();
          showToast(`${a.textContent} — editable in config.js`);
        });
      }
    });
  }

  function initDropdowns() {
    document.querySelectorAll("[data-menu-btn]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const menuId = btn.getAttribute("data-menu-btn");
        document.querySelectorAll(".exp-menu").forEach((m) => {
          if (m.id !== menuId) m.classList.remove("open");
        });
        const target = document.getElementById(menuId);
        if (target) target.classList.toggle("open");
      });
    });

    document.addEventListener("click", () => {
      document.querySelectorAll(".exp-menu").forEach((m) => m.classList.remove("open"));
    });
  }

  function startAutoRefresh() {
    clearInterval(autoRefreshTimer);
    if (!autoRefreshEnabled) return;
    autoRefreshTimer = setInterval(() => {
      const homeEl = document.getElementById("view-home");
      if (homeEl && homeEl.classList.contains("active") && !document.hidden) {
        loadHome();
      }
    }, 15000);
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindBannerLinks();
    initDropdowns();

    // Dismiss banner
    const closeBanner = document.getElementById("close-banner");
    if (closeBanner) {
      closeBanner.addEventListener("click", () => {
        document.getElementById("exp-banner").style.display = "none";
      });
    }

    // Search form
    const searchForm = document.getElementById("exp-search-form");
    if (searchForm) {
      searchForm.addEventListener("submit", (e) => {
        e.preventDefault();
        runSearch(document.getElementById("exp-search-input").value);
      });
    }

    // Global delegated clicks (block links, tx links, address links, copy miner addr, nav actions)
    document.addEventListener("click", async (e) => {
      const blockEl = e.target.closest("[data-open-block]");
      if (blockEl) {
        e.preventDefault();
        return openBlock(blockEl.getAttribute("data-open-block"));
      }

      const txEl = e.target.closest("[data-open-tx]");
      if (txEl) {
        e.preventDefault();
        return openTx(txEl.getAttribute("data-open-tx"), txEl.getAttribute("data-blockhash") || "");
      }

      const addrEl = e.target.closest("[data-open-addr]");
      if (addrEl) {
        e.preventDefault();
        return openAddress(addrEl.getAttribute("data-open-addr"));
      }

      const copyEl = e.target.closest("[data-copy-addr]");
      if (copyEl) {
        const addr = copyEl.getAttribute("data-copy-addr");
        if (addr) {
          try {
            await navigator.clipboard.writeText(addr);
            showToast(`Copied: ${shortAddr(addr)}`);
          } catch (_) {}
        }
        return;
      }

      if (e.target.closest("#btn-back-home") || e.target.closest("[data-go-home]")) {
        e.preventDefault();
        showView("view-home");
        loadHome();
        return;
      }

      if (e.target.closest("[data-go-browse]")) {
        e.preventDefault();
        loadBrowse(0);
        return;
      }

      if (e.target.closest("[data-go-peers]")) {
        e.preventDefault();
        loadPeers();
        return;
      }

      if (e.target.closest("#btn-refresh-peers")) {
        e.preventDefault();
        loadPeers();
        showToast("Peers refreshed");
        return;
      }

      if (e.target.closest("#btn-copy-seed")) {
        e.preventDefault();
        const seedText = `addnode=${(document.getElementById("pr-seed").textContent || "").trim()}`;
        try {
          await navigator.clipboard.writeText(seedText);
          showToast(`Copied: ${seedText}`);
        } catch (_) {}
        return;
      }

      if (e.target.closest("[data-go-richlist]")) {
        e.preventDefault();
        loadRichList(false);
        return;
      }

      if (e.target.closest("#btn-refresh-richlist")) {
        e.preventDefault();
        loadRichList(true);
        showToast("Refreshing Top 100 UTXO snapshot...");
        return;
      }

      if (e.target.closest("#btn-prev-page")) {
        return loadBrowse(Math.max(0, currentOffset - currentLimit));
      }

      if (e.target.closest("#btn-next-page")) {
        return loadBrowse(currentOffset + currentLimit);
      }

      if (e.target.closest("[data-refresh-now]")) {
        loadHome();
        showToast("Explorer refreshed");
        return;
      }

      if (e.target.closest("#btn-toggle-autorefresh")) {
        autoRefreshEnabled = !autoRefreshEnabled;
        const lbl = document.getElementById("autorefresh-state");
        if (lbl) lbl.textContent = autoRefreshEnabled ? "ON" : "OFF";
        startAutoRefresh();
        showToast(`Auto-refresh: ${autoRefreshEnabled ? "ON (15s)" : "OFF"}`);
      }
    });

    if (window.location.hash === "#richlist") {
      loadHome();
      loadRichList(false);
    } else if (window.location.hash === "#peers") {
      loadHome();
      loadPeers();
    } else {
      loadHome();
    }
    startAutoRefresh();
  });
})();
