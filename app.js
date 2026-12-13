/**
 * Briskcoin (BKC) Website Scripts
 * - Left & right blue constellation particle network on hero canvas
 * - Dynamic link binding from config.js
 * - Mobile navbar toggle, scroll-spy, copy-to-clipboard, toast notifications
 */
(function () {
  "use strict";

  const cfg = window.BRISKCOIN_CONFIG || { links: {}, mining: {}, maintainer: {} };

  /* =========================================================
     1. TOAST NOTIFICATION
     ========================================================= */
  let toastTimer = null;
  function showToast(message) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.remove("show");
    }, 3200);
  }

  /* =========================================================
     2. WIRE CONFIG LINKS
     ========================================================= */
  function bindConfigLinks() {
    const links = cfg.links || {};
    document.querySelectorAll("[data-link]").forEach((el) => {
      const key = el.getAttribute("data-link");
      const label = el.getAttribute("data-label") || el.getAttribute("data-tooltip") || key;
      const url = (links[key] || "").trim();

      if (url) {
        el.setAttribute("href", url);
        if (/^https?:\/\//i.test(url)) {
          el.setAttribute("target", "_blank");
          el.setAttribute("rel", "noopener noreferrer");
        } else {
          el.removeAttribute("target");
          el.removeAttribute("rel");
        }
      } else {
        el.setAttribute("href", "#");
        el.addEventListener("click", (e) => {
          e.preventDefault();
          showToast(`${label} — Coming soon (editable in config.js)`);
        });
      }
    });
  }

  /* =========================================================
     3. MOBILE NAV & SCROLL-SPY
     ========================================================= */
  function initNavigation() {
    const toggle = document.getElementById("nav-toggle");
    const navList = document.getElementById("nav-links");
    const navAnchors = Array.from(document.querySelectorAll(".nav-links a[href^='#']"));

    if (toggle && navList) {
      toggle.addEventListener("click", () => {
        const isOpen = navList.classList.toggle("open");
        toggle.setAttribute("aria-expanded", String(isOpen));
      });

      navAnchors.forEach((a) => {
        a.addEventListener("click", () => {
          navList.classList.remove("open");
          toggle.setAttribute("aria-expanded", "false");
        });
      });
    }

    const sections = navAnchors
      .map((a) => document.querySelector(a.getAttribute("href")))
      .filter(Boolean);

    function updateActiveNav() {
      const scrollPos = window.scrollY + 120;
      let currentId = "";
      for (const sec of sections) {
        if (sec.offsetTop <= scrollPos) {
          currentId = sec.id;
        }
      }
      navAnchors.forEach((a) => {
        const targetId = a.getAttribute("href").slice(1);
        a.classList.toggle("active", targetId === currentId);
      });
    }

    window.addEventListener("scroll", updateActiveNav, { passive: true });
    updateActiveNav();
  }

  /* =========================================================
     4. COPY-TO-CLIPBOARD BUTTONS
     ========================================================= */
  function initCopyButtons() {
    document.querySelectorAll("[data-copy]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const targetId = btn.getAttribute("data-copy");
        const directText = btn.getAttribute("data-copy-text");
        let text = directText || "";

        if (!text && targetId) {
          const node = document.getElementById(targetId);
          if (node) text = node.textContent.trim();
        }
        if (!text) return;

        try {
          await navigator.clipboard.writeText(text);
        } catch (_) {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }

        const original = btn.textContent;
        btn.textContent = "Copied!";
        btn.classList.add("copied");
        setTimeout(() => {
          btn.textContent = original;
          btn.classList.remove("copied");
        }, 1600);
      });
    });
  }

  /* =========================================================
     5. HERO CONSTELLATION CANVAS (Left-Bottom & Right Edge Mesh)
     ========================================================= */
  function initConstellation() {
    const canvas = document.getElementById("constellation-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let particles = [];
    let animId = null;

    function createParticles() {
      particles = [];
      const isCompact = width < 768;
      const leftCount = isCompact ? 14 : 30;
      const rightCount = isCompact ? 22 : 52;

      // Left-bottom cluster (matching screenshot)
      for (let i = 0; i < leftCount; i++) {
        const edgeBias = Math.pow(Math.random(), 1.5);
        particles.push({
          side: "left",
          x: edgeBias * width * (isCompact ? 0.28 : 0.2),
          y: height * (0.44 + Math.random() * 0.58),
          vx: (Math.random() - 0.5) * 0.22,
          vy: (Math.random() - 0.5) * 0.22,
          r: 1.2 + Math.random() * 2.5,
          alpha: 0.35 + Math.random() * 0.58,
          bright: Math.random() > 0.72
        });
      }

      // Right full-edge cluster (denser, matching screenshot)
      for (let i = 0; i < rightCount; i++) {
        const edgeBias = Math.pow(Math.random(), 1.45);
        particles.push({
          side: "right",
          x: width - edgeBias * width * (isCompact ? 0.3 : 0.24),
          y: height * (0.04 + Math.random() * 0.94),
          vx: (Math.random() - 0.5) * 0.24,
          vy: (Math.random() - 0.5) * 0.24,
          r: 1.1 + Math.random() * 2.8,
          alpha: 0.32 + Math.random() * 0.62,
          bright: Math.random() > 0.68
        });
      }
    }

    function resize() {
      const hero = canvas.parentElement;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = hero ? hero.clientWidth : window.innerWidth;
      height = hero ? hero.clientHeight : window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      createParticles();
    }

    function draw() {
      ctx.clearRect(0, 0, width, height);
      const maxDist = width < 768 ? 95 : 135;

      // Update positions gently within their side zones
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;

        if (p.side === "left") {
          const maxX = width * 0.24;
          if (p.x < -10 || p.x > maxX) p.vx *= -1;
          if (p.y < height * 0.38 || p.y > height + 10) p.vy *= -1;
        } else {
          const minX = width * 0.74;
          if (p.x < minX || p.x > width + 10) p.vx *= -1;
          if (p.y < -10 || p.y > height + 10) p.vy *= -1;
        }
      }

      // Draw connecting lines within same side
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          if (a.side !== b.side) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < maxDist) {
            const opacity = (1 - dist / maxDist) * 0.26;
            ctx.strokeStyle = `rgba(74, 158, 255, ${opacity.toFixed(3)})`;
            ctx.lineWidth = 0.85;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Draw nodes
      for (const p of particles) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.bright
          ? `rgba(125, 211, 252, ${p.alpha.toFixed(2)})`
          : `rgba(56, 152, 255, ${p.alpha.toFixed(2)})`;
        ctx.fill();

        if (p.bright) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 2.4, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(74, 174, 255, ${(p.alpha * 0.14).toFixed(3)})`;
          ctx.fill();
        }
      }

      animId = window.requestAnimationFrame(draw);
    }

    resize();
    draw();

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 150);
    });

    document.addEventListener("visibilitychange", () => {
      if (document.hidden && animId) {
        cancelAnimationFrame(animId);
        animId = null;
      } else if (!document.hidden && !animId) {
        draw();
      }
    });
  }

  /* =========================================================
     INIT
     ========================================================= */
  document.addEventListener("DOMContentLoaded", () => {
    bindConfigLinks();
    initNavigation();
    initCopyButtons();
    initConstellation();
  });
})();
