/**
 * Briskcoin (BKC) Live RPC Block Explorer Server
 * Zero external npm dependencies — runs directly with Node.js (v18+).
 *
 * Security:
 *  - Read-only blockchain RPC methods ONLY (no wallet/spending RPCs).
 *  - Never exposes raw peer IP addresses or local RPC credentials.
 *  - Reads auth automatically from Briskcoin Core's .cookie file or briskcoin.conf.
 *
 * Usage:
 *   node explorer-server.js
 * Optional env vars:
 *   PORT=3002
 *   BKC_DATADIR="D:\Briskcoin block"
 *   BKC_RPC_HOST=127.0.0.1
 *   BKC_RPC_PORT=8552
 *   BKC_RPC_USER=...
 *   BKC_RPC_PASS=...
 */
"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const PORT = parseInt(process.env.PORT || "3002", 10);
const RPC_HOST = process.env.BKC_RPC_HOST || "127.0.0.1";
const RPC_PORT = parseInt(process.env.BKC_RPC_PORT || "8552", 10);
const ROOT_DIR = __dirname;

const DEFAULT_DATADIRS = [
  process.env.BKC_DATADIR,
  "D:\\Briskcoin block",
  path.join(process.env.APPDATA || "", "Briskcoin"),
  path.join(process.env.HOME || "", ".briskcoin")
].filter(Boolean);

// Briskcoin consensus constants (verified from src/validation.cpp & consensus/amount.h)
const MAX_SUPPLY_BKC = 35000000;
const MAX_BLOCK_WEIGHT = 32000000;
const TARGET_BLOCK_TIME = 30; // seconds
const RETARGET_INTERVAL = 120; // blocks (1 hour)
const HALVING_INTERVAL = 2102400;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

/* =========================================================
   RPC AUTH DISCOVERY (.cookie or briskcoin.conf)
   ========================================================= */
function readRpcAuth() {
  if (process.env.BKC_RPC_USER && process.env.BKC_RPC_PASS) {
    return `${process.env.BKC_RPC_USER}:${process.env.BKC_RPC_PASS}`;
  }

  for (const dir of DEFAULT_DATADIRS) {
    // 1. Check .cookie (auto-created by Briskcoin Core when server=1)
    const cookiePath = path.join(dir, ".cookie");
    if (fs.existsSync(cookiePath)) {
      try {
        const cookie = fs.readFileSync(cookiePath, "utf8").trim();
        if (cookie.includes(":")) return cookie;
      } catch (_) {}
    }

    // 2. Check briskcoin.conf for rpcuser / rpcpassword
    const confPath = path.join(dir, "briskcoin.conf");
    if (fs.existsSync(confPath)) {
      try {
        const lines = fs.readFileSync(confPath, "utf8").split(/\r?\n/);
        let user = "";
        let pass = "";
        for (const raw of lines) {
          const line = raw.trim();
          if (!line || line.startsWith("#")) continue;
          if (line.startsWith("rpcuser=")) user = line.slice(8).trim();
          if (line.startsWith("rpcpassword=")) pass = line.slice(12).trim();
        }
        if (user && pass) return `${user}:${pass}`;
      } catch (_) {}
    }
  }
  return null;
}

function rpcCall(method, params = [], timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const auth = readRpcAuth();
    if (!auth) {
      return reject(
        new Error(
          "Briskcoin Core RPC auth not found. Enable RPC server (server=1 in briskcoin.conf) and restart Briskcoin Core."
        )
      );
    }

    const payload = JSON.stringify({ jsonrpc: "1.0", id: "bkc-exp", method, params });
    const req = http.request(
      {
        hostname: RPC_HOST,
        port: RPC_PORT,
        path: "/",
        method: "POST",
        timeout: timeoutMs,
        headers: {
          "Content-Type": "text/plain",
          "Content-Length": Buffer.byteLength(payload),
          Authorization: "Basic " + Buffer.from(auth).toString("base64")
        }
      },
      (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          try {
            const parsed = JSON.parse(body);
            if (parsed.error) {
              return reject(new Error(parsed.error.message || JSON.stringify(parsed.error)));
            }
            resolve(parsed.result);
          } catch (err) {
            reject(new Error(`RPC invalid response (HTTP ${res.statusCode}): ${body.slice(0, 140)}`));
          }
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("RPC request timed out"));
    });
    req.on("error", (err) => {
      reject(new Error(`Cannot connect to Briskcoin Core RPC at ${RPC_HOST}:${RPC_PORT} (${err.code || err.message})`));
    });
    req.write(payload);
    req.end();
  });
}

/* =========================================================
   BRISKCOIN SUPPLY & MINER TAG HELPERS
   ========================================================= */
function calculateCirculatingSupply(height) {
  if (height <= 0) return 0;
  let total = 0;

  // Block 1: GET_PRE_VALUES = 3,500,000 BKC
  if (height >= 1) total += 3500000;

  // Blocks 2..50,000 -> 50 BKC
  if (height > 1) {
    const c = Math.min(height, 50000) - 1;
    total += c * 50;
  }
  // Blocks 50,001..100,000 -> 20 BKC
  if (height > 50000) {
    const c = Math.min(height, 100000) - 50000;
    total += c * 20;
  }
  // Blocks 100,001..500,000 -> 10 BKC
  if (height > 100000) {
    const c = Math.min(height, 500000) - 100000;
    total += c * 10;
  }
  // Blocks 500,001+ -> 5 BKC (halving every 2,102,400 blocks)
  if (height > 500000) {
    let remaining = height - 500000;
    let cursor = 500001;
    while (remaining > 0) {
      const halvings = Math.floor(cursor / HALVING_INTERVAL);
      if (halvings >= 64) break;
      const nextHalvingBlock = (halvings + 1) * HALVING_INTERVAL;
      const span = Math.min(remaining, nextHalvingBlock - cursor);
      const reward = 5 / Math.pow(2, halvings);
      total += span * reward;
      cursor += span;
      remaining -= span;
    }
  }
  return Math.min(total, MAX_SUPPLY_BKC);
}

function getBlockSubsidyAt(height) {
  const halvings = Math.floor(height / HALVING_INTERVAL);
  if (halvings >= 64) return 0;
  let base = 5;
  if (height === 1) base = 3500000;
  else if (height > 1 && height <= 50000) base = 50;
  else if (height > 50000 && height <= 100000) base = 20;
  else if (height > 100000 && height <= 500000) base = 10;
  return base / Math.pow(2, halvings);
}

const KNOWN_POOLS = [
  { match: /satoshipool|thesatoshipool/i, name: "TheSatoshiPool" },
  { match: /miningcore/i, name: "Miningcore" },
  { match: /ckpool/i, name: "Ckpool" },
  { match: /solopool/i, name: "Solopool" },
  { match: /zpool/i, name: "Zpool" },
  { match: /zergpool/i, name: "Zergpool" },
  { match: /yiimp/i, name: "Yiimp" },
  { match: /rplant/i, name: "Rplant" },
  { match: /bitaxe/i, name: "Bitaxe" },
  { match: /public-pool/i, name: "Public-Pool" },
  { match: /viabtc/i, name: "ViaBTC" },
  { match: /f2pool/i, name: "F2Pool" },
  { match: /antpool/i, name: "AntPool" },
  { match: /nomp|mpos/i, name: "NOMP Pool" }
];

function extractMinerInfo(block) {
  const coinbaseTx = block.tx && block.tx[0];
  let coinbaseAscii = "";
  let payoutAddress = "";

  if (coinbaseTx) {
    const hex = coinbaseTx.vin && coinbaseTx.vin[0] && coinbaseTx.vin[0].coinbase;
    if (hex) {
      try {
        const buf = Buffer.from(hex, "hex");
        coinbaseAscii = buf.toString("latin1").replace(/[^\x20-\x7e]+/g, " ").trim();
      } catch (_) {}
    }

    if (Array.isArray(coinbaseTx.vout)) {
      for (const out of coinbaseTx.vout) {
        const spk = out.scriptPubKey || {};
        if (spk.address) {
          payoutAddress = spk.address;
          break;
        }
        if (Array.isArray(spk.addresses) && spk.addresses[0]) {
          payoutAddress = spk.addresses[0];
          break;
        }
      }
    }
  }

  // Known public pool coinbase payout addresses
  if (payoutAddress === "B5wEUPPJ9Hut2JwD8v7qQAgiXwyMjz5CeA") {
    return { name: "TheSatoshiPool", isPool: true, address: payoutAddress, tag: "TheSatoshiPool" };
  }

  for (const pool of KNOWN_POOLS) {
    if (pool.match.test(coinbaseAscii)) {
      return { name: pool.name, isPool: true, address: payoutAddress, tag: coinbaseAscii.slice(0, 64) };
    }
  }

  // Fallback: check for /PoolName/ style marker in coinbase
  const slashTag = coinbaseAscii.match(/\/([A-Za-z0-9._-]{3,24})\//);
  if (slashTag && !/^BKC$/i.test(slashTag[1])) {
    return { name: slashTag[1], isPool: true, address: payoutAddress, tag: coinbaseAscii.slice(0, 64) };
  }

  return {
    name: payoutAddress || "Unknown",
    isPool: false,
    address: payoutAddress,
    tag: coinbaseAscii.slice(0, 64)
  };
}

function summarizeBlock(block, prevBlockTime) {
  const txList = Array.isArray(block.tx) ? block.tx : [];
  let totalOut = 0;
  let coinbaseOut = 0;

  for (let i = 0; i < txList.length; i++) {
    const tx = txList[i];
    let txSum = 0;
    if (Array.isArray(tx.vout)) {
      for (const o of tx.vout) txSum += Number(o.value || 0);
    }
    totalOut += txSum;
    if (i === 0) coinbaseOut = txSum;
  }

  const subsidy = getBlockSubsidyAt(block.height);
  const totalFees = Math.max(0, Number((coinbaseOut - subsidy).toFixed(8)));
  const ttm = prevBlockTime != null ? Math.max(0, block.time - prevBlockTime) : null;
  const pctFull = Math.min(100, Math.round(((block.weight || block.size * 4 || 0) / MAX_BLOCK_WEIGHT) * 100));

  // Estimate fee rates (sat/vB) across non-coinbase txs
  let feeRates = [0, 0, 0];
  if (txList.length > 1 && totalFees > 0) {
    const nonCbVsize = txList.slice(1).reduce((acc, t) => acc + (t.vsize || t.size || 200), 0);
    const avgSatVb = nonCbVsize > 0 ? Math.round((totalFees * 1e8) / nonCbVsize) : 0;
    feeRates = [avgSatVb, avgSatVb, avgSatVb];
  }

  return {
    height: block.height,
    hash: block.hash,
    time: block.time,
    ttm,
    miner: extractMinerInfo(block),
    txCount: block.nTx || txList.length,
    volume: Number(totalOut.toFixed(4)),
    feeRates,
    totalFees,
    pctFull,
    size: block.size,
    weight: block.weight,
    difficulty: block.difficulty
  };
}

/* =========================================================
   SIMPLE SHORT-TTL CACHE (5 SECONDS)
   ========================================================= */
let summaryCache = { ts: 0, data: null };

async function getSummaryData() {
  const now = Date.now();
  if (summaryCache.data && now - summaryCache.ts < 5000) {
    return summaryCache.data;
  }

  const [chainInfo, mempoolInfo, netInfo, hashrate7d, hashrate24h, feeFast, feeMed, indexInfo] = await Promise.all([
    rpcCall("getblockchaininfo"),
    rpcCall("getmempoolinfo"),
    rpcCall("getnetworkinfo"),
    rpcCall("getnetworkhashps", [20160]).catch(() => rpcCall("getnetworkhashps", [120]).catch(() => 0)),
    rpcCall("getnetworkhashps", [2880]).catch(() => 0),
    rpcCall("estimatesmartfee", [2]).catch(() => ({})),
    rpcCall("estimatesmartfee", [6]).catch(() => ({})),
    rpcCall("getindexinfo").catch(() => ({}))
  ]);

  const height = chainInfo.blocks || 0;
  const circulating = calculateCirculatingSupply(height);
  const retargetPos = height % RETARGET_INTERVAL;
  const blocksToRetarget = RETARGET_INTERVAL - retargetPos;

  // Estimate difficulty delta over current retarget window
  let diffDeltaPct = null;
  try {
    const windowStartHeight = Math.max(0, height - Math.max(retargetPos, 1));
    const [tipHash, startHash] = await Promise.all([
      rpcCall("getblockhash", [height]),
      rpcCall("getblockhash", [windowStartHeight])
    ]);
    const [tipHdr, startHdr] = await Promise.all([
      rpcCall("getblockheader", [tipHash]),
      rpcCall("getblockheader", [startHash])
    ]);
    const elapsed = Math.max(1, tipHdr.time - startHdr.time);
    const expected = Math.max(1, (height - windowStartHeight) * TARGET_BLOCK_TIME);
    if (height - windowStartHeight >= 5) {
      diffDeltaPct = Number((((expected / elapsed) - 1) * 100).toFixed(2));
    }
  } catch (_) {}

  const fastSatVb = feeFast && feeFast.feerate ? Number(((feeFast.feerate * 1e8) / 1000).toFixed(2)) : 1;
  const medSatVb = feeMed && feeMed.feerate ? Number(((feeMed.feerate * 1e8) / 1000).toFixed(2)) : 1;

  const data = {
    mode: "live",
    chain: chainInfo.chain || "main",
    blocks: height,
    headers: chainInfo.headers || height,
    verificationProgress: chainInfo.verificationprogress || 1,
    difficulty: chainInfo.difficulty || 0,
    diffDeltaPct,
    blocksToRetarget,
    retargetInterval: RETARGET_INTERVAL,
    hashrate7d: Number(hashrate7d || 0),
    hashrate24h: Number(hashrate24h || 0),
    maxSupply: MAX_SUPPLY_BKC,
    circulatingSupply: Math.round(circulating),
    supplyPct: Number(((circulating / MAX_SUPPLY_BKC) * 100).toFixed(2)),
    blockReward: getBlockSubsidyAt(height),
    mempool: {
      size: mempoolInfo.size || 0,
      bytes: mempoolInfo.bytes || 0,
      totalFee: Number(mempoolInfo.total_fee || 0),
      minFeeSatVb: mempoolInfo.mempoolminfee ? Number(((mempoolInfo.mempoolminfee * 1e8) / 1000).toFixed(2)) : 1
    },
    nextBlock: {
      minSatVb: 1,
      medSatVb,
      highSatVb: fastSatVb,
      txCount: mempoolInfo.size || 0,
      pctFull: Math.min(100, Math.round((((mempoolInfo.bytes || 0) * 4) / MAX_BLOCK_WEIGHT) * 100)),
      totalFee: Number(mempoolInfo.total_fee || 0)
    },
    node: {
      subversion: netInfo.subversion || "/BriskcoinCore:2.0.0/",
      connections: netInfo.connections || 0,
      txindex: indexInfo && indexInfo.txindex
        ? {
            synced: Boolean(indexInfo.txindex.synced),
            bestHeight: indexInfo.txindex.best_block_height || 0
          }
        : null
    }
  };

  summaryCache = { ts: now, data };
  return data;
}

async function getLatestBlocks(limit = 10, offset = 0) {
  const tipHeight = await rpcCall("getblockcount");
  const start = Math.max(0, tipHeight - offset);
  const safeLimit = Math.min(Math.max(1, limit), 25);

  const heights = [];
  for (let h = start; h >= Math.max(0, start - safeLimit); h--) {
    heights.push(h);
  }

  const hashes = await Promise.all(heights.map((h) => rpcCall("getblockhash", [h])));
  const rawBlocks = await Promise.all(hashes.map((hash) => rpcCall("getblock", [hash, 2])));

  const rows = [];
  for (let i = 0; i < Math.min(safeLimit, rawBlocks.length); i++) {
    const cur = rawBlocks[i];
    const prev = rawBlocks[i + 1];
    rows.push(summarizeBlock(cur, prev ? prev.time : null));
  }

  return { tipHeight, offset, limit: safeLimit, blocks: rows };
}

async function getBlockDetail(id) {
  let hash = String(id).trim();
  if (/^\d+$/.test(hash)) {
    hash = await rpcCall("getblockhash", [parseInt(hash, 10)]);
  }
  const block = await rpcCall("getblock", [hash, 2]);
  let prevTime = null;
  if (block.previousblockhash) {
    try {
      const prevHdr = await rpcCall("getblockheader", [block.previousblockhash]);
      prevTime = prevHdr.time;
    } catch (_) {}
  }

  const summary = summarizeBlock(block, prevTime);
  const txs = (block.tx || []).map((tx, idx) => {
    const outputs = (tx.vout || []).map((o) => ({
      n: o.n,
      value: Number(o.value || 0),
      address: (o.scriptPubKey && (o.scriptPubKey.address || (o.scriptPubKey.addresses && o.scriptPubKey.addresses[0]))) || (o.scriptPubKey && o.scriptPubKey.type) || "script"
    }));
    const totalOut = outputs.reduce((a, b) => a + b.value, 0);
    return {
      txid: tx.txid,
      isCoinbase: idx === 0,
      vinCount: (tx.vin || []).length,
      voutCount: outputs.length,
      vsize: tx.vsize || tx.size,
      totalOut: Number(totalOut.toFixed(8)),
      outputs
    };
  });

  return {
    ...summary,
    confirmations: block.confirmations,
    merkleroot: block.merkleroot,
    versionHex: block.versionHex,
    bits: block.bits,
    nonce: block.nonce,
    previousblockhash: block.previousblockhash || null,
    nextblockhash: block.nextblockhash || null,
    txs
  };
}

async function getTxDetail(txid, blockhash) {
  const params = blockhash ? [txid, true, blockhash] : [txid, true];
  const tx = await rpcCall("getrawtransaction", params);
  const outputs = (tx.vout || []).map((o) => ({
    n: o.n,
    value: Number(o.value || 0),
    type: (o.scriptPubKey && o.scriptPubKey.type) || "unknown",
    address: (o.scriptPubKey && (o.scriptPubKey.address || (o.scriptPubKey.addresses && o.scriptPubKey.addresses[0]))) || "nonstandard"
  }));
  const inputs = (tx.vin || []).map((i) => ({
    coinbase: Boolean(i.coinbase),
    txid: i.txid || null,
    vout: i.vout != null ? i.vout : null
  }));
  const totalOut = outputs.reduce((a, b) => a + b.value, 0);
  return {
    txid: tx.txid,
    hash: tx.hash,
    blockhash: tx.blockhash || null,
    confirmations: tx.confirmations || 0,
    time: tx.time || tx.blocktime || null,
    size: tx.size,
    vsize: tx.vsize || tx.size,
    weight: tx.weight,
    totalOut: Number(totalOut.toFixed(8)),
    inputs,
    outputs
  };
}

async function getAddressDetail(address) {
  const valid = await rpcCall("validateaddress", [address]);
  if (!valid || !valid.isvalid) {
    throw new Error("Invalid Briskcoin address.");
  }
  const scan = await rpcCall("scantxoutset", ["start", [`addr(${address})`]], 60000);
  return {
    address,
    balance: Number((scan.total_amount || 0).toFixed(8)),
    utxoCount: Array.isArray(scan.unspents) ? scan.unspents.length : 0,
    height: scan.height || 0,
    utxos: (scan.unspents || []).slice(0, 50).map((u) => ({
      txid: u.txid,
      vout: u.vout,
      amount: Number(u.amount || 0),
      height: u.height,
      coinbase: Boolean(u.coinbase)
    }))
  };
}

/* =========================================================
   HTTP SERVER ROUTER
   ========================================================= */
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Private-Network": "true",
  "Cache-Control": "no-store"
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    ...CORS_HEADERS
  });
  res.end(body);
}

function serveStatic(reqPath, res) {
  let cleanPath = reqPath === "/" ? "/index.html" : reqPath;
  cleanPath = decodeURIComponent(cleanPath).replace(/\.\./g, "");
  const fullPath = path.join(ROOT_DIR, cleanPath);

  if (!fullPath.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }

  fs.stat(fullPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not Found");
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    fs.createReadStream(fullPath).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") {
      res.writeHead(204, CORS_HEADERS);
      return res.end();
    }
    const parsedUrl = new URL(req.url, `http://localhost:${PORT}`);
    const pathname = parsedUrl.pathname;

    if (pathname === "/api/summary") {
      return sendJson(res, 200, await getSummaryData());
    }

    if (pathname === "/api/blocks") {
      const limit = parseInt(parsedUrl.searchParams.get("limit") || "10", 10);
      const offset = parseInt(parsedUrl.searchParams.get("offset") || "0", 10);
      return sendJson(res, 200, await getLatestBlocks(limit, offset));
    }

    if (pathname.startsWith("/api/block/")) {
      const id = decodeURIComponent(pathname.slice("/api/block/".length));
      return sendJson(res, 200, await getBlockDetail(id));
    }

    if (pathname.startsWith("/api/tx/")) {
      const txid = decodeURIComponent(pathname.slice("/api/tx/".length));
      const blockhash = parsedUrl.searchParams.get("blockhash") || "";
      return sendJson(res, 200, await getTxDetail(txid, blockhash));
    }

    if (pathname.startsWith("/api/address/")) {
      const addr = decodeURIComponent(pathname.slice("/api/address/".length));
      return sendJson(res, 200, await getAddressDetail(addr));
    }

    if (pathname === "/api/search") {
      const q = (parsedUrl.searchParams.get("q") || "").trim();
      if (!q) return sendJson(res, 400, { error: "Empty search query" });

      if (/^\d+$/.test(q)) {
        return sendJson(res, 200, { type: "block", data: await getBlockDetail(q) });
      }
      if (/^[0-9a-fA-F]{64}$/.test(q)) {
        try {
          return sendJson(res, 200, { type: "block", data: await getBlockDetail(q) });
        } catch (_) {
          return sendJson(res, 200, { type: "tx", data: await getTxDetail(q) });
        }
      }
      return sendJson(res, 200, { type: "address", data: await getAddressDetail(q) });
    }

    serveStatic(pathname, res);
  } catch (err) {
    sendJson(res, 502, { error: err.message || "RPC error" });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log("==================================================");
  console.log("  Briskcoin (BKC) Live RPC Block Explorer");
  console.log(`  Website:  http://localhost:${PORT}/`);
  console.log(`  Explorer: http://localhost:${PORT}/explorer.html`);
  console.log(`  RPC Node: http://${RPC_HOST}:${RPC_PORT}`);
  console.log("==================================================");
});
