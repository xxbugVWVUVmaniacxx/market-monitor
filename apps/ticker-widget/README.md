# Ticker Widget

A small, frameless desktop widget (Windows + macOS) that shows your watchlist: live price, daily change (▲/▼ plus a blue/orange color pair that is safe for red-green color blindness), an intraday sparkline, the day range and volume. It lives in the tray / menu bar.

> Install packages, unsigned-app workarounds, update behavior and release steps are documented with the release pipeline (Milestone B).

## Development

From the repo root (Node 26, see `.nvmrc`):

```sh
npm ci
npm run dev          # start the app with hot reload
npm test             # unit tests (fixtures only, no network)
npm run lint         # ESLint, zero warnings allowed
npm run typecheck    # tsc --noEmit for main/preload, renderer and scripts
npm run build        # bundle into apps/ticker-widget/out/
npm run smoke        # build, launch with live data, expect "SMOKE OK ..."
npm run smoke:ui     # build, drive the UI end to end, restart, check persistence
npm run screenshots  # build, write review PNGs to apps/ticker-widget/review/
npm run icons        # regenerate build/ icons from build/icon.svg
npm run fixtures     # re-capture Yahoo responses into test/fixtures/
```

Layout: `src/main` (lifecycle, window, tray, poller, settings, IPC), `src/preload` (typed `window.ticker` API), `src/renderer` (vanilla TypeScript + CSS UI), `src/shared` (pure, unit-tested logic and types).

## Disclaimer

Data from Yahoo Finance's unofficial public endpoint. It may be delayed, incomplete, or stop working. For personal informational use only. Not investment advice.
