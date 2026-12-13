# Briskcoin (BKC) Community Website

Official static portal, Blockchain Explorer UI, and 100% offline Komodo Wallet recovery tool for the **Briskcoin (BKC)** Proof-of-Work network (`BKC 2.0 merged with BTC 28.0`).

- **Lead Maintainer:** Adamox
- **Community Discord:** https://discord.gg/5gGCsPdYyQ
- **License:** MIT

## Structure
- `index.html` — Main Briskcoin portal & project specifications
- `explorer.html` — Briskcoin Blockchain Explorer UI (works in Preview Mode statically or Live Mode with `explorer-server.js`)
- `recovery.html` — 100% offline Komodo Wallet (`m/44'/1918'`) to Briskcoin Core descriptor recovery tool
- `config.js` — Central configuration file for all community, download, mining, and explorer links
- `explorer-server.js` — Optional zero-dependency local Node.js RPC backend connecting to Briskcoin Core (`127.0.0.1:8552`)
