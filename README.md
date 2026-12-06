# market-monitor

Personal financial market monitoring tools, kept together in one npm-workspaces monorepo. Each tool lives under `apps/`; design briefs and decision logs live in `docs/design/`. Run `npm ci` once at the repo root, then use the root scripts (for example `npm run dev`), which proxy to the app.

| App | Path | What it is |
|---|---|---|
| Ticker Widget | [`apps/ticker-widget`](apps/ticker-widget) | Small Electron desktop widget (Windows + macOS) showing a watchlist with live price, daily move, intraday sparkline, day range and volume. |
