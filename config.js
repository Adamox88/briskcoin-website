/**
 * Briskcoin (BKC) Website Configuration
 * Edit all external links here in one place — no need to touch index.html.
 * Leave a URL as "" (empty string) to show a clean "Coming Soon / Configure in config.js" notice.
 */
window.BRISKCOIN_CONFIG = {
  // Hero Top 6 Action Buttons (3x2 Grid)
  links: {
    whitepaper: "#briskcoin",                           // Whitepaper / Docs (or external PDF URL)
    explorer: "explorer.html",                          // Briskcoin Blockchain Explorer
    market: "#buy",                                     // Market / CoinCodex / Exchange tracker URL
    faq: "recovery.html",                               // FAQ / Komodo Offline Wallet Recovery Tool
    mining: "https://thesatoshipool.cloud",             // Active Mining Pool (The Satoshi Pool)
    faucet: "",                                         // Community Faucet URL (set when live)

    // Community Buttons (Discord active)
    discord: "https://discord.gg/5gGCsPdYyQ",           // Briskcoin (BKC) Community Discord
    bitcointalk: "",                                    // BitcoinTalk ANN thread URL
    usdtPair: "#buy",                                   // BKC/USDT Market or Swap URL
    tipbot: "",                                         // Discord Tip Bot URL

    // Downloads & Code
    githubRepo: "https://github.com/Adamox88/Briskcoin",
    releaseWin: "https://github.com/Adamox88/Briskcoin/releases/download/v2.0.1/briskcoin-2.0.1-win64.zip",
    releaseLinux: "https://github.com/Adamox88/Briskcoin/releases/download/v2.0.1/briskcoin-2.0.1-x86_64-linux-gnu.tar.gz",
    recoveryTool: "recovery.html"                       // Local 100% Offline Komodo Recovery Tool
  },

  // Permanent live Briskcoin Explorer API URL (via Tailscale Funnel)
  explorerApiUrl: "https://desktop-7l3itgf.taild82ac2.ts.net",

  // Live Mining Pool Info
  mining: {
    poolName: "The Satoshi Pool",
    poolUrl: "https://thesatoshipool.cloud",
    stratumPplns: "stratum+tcp://stratum.thesatoshipool.cloud:5003",
    stratumSolo: "stratum+tcp://stratum.thesatoshipool.cloud:5004",
    fee: "0%"
  },

  // Developer / Revival Maintainer Info
  maintainer: {
    name: "Adamox",
    role: "Lead Developer & Community Revival Maintainer"
  }
};
