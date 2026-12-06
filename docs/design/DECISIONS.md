# Decisions log

Choices made where the build brief (`01-ticker-widget-build-prompt.md`) was silent. One line each: decision — reason.

## Ticker Widget, Milestone A (2026-12-06)

- TypeScript is pinned to `~6.0.3`, not the newest 7.x — `typescript-eslint` 8.74 supports TypeScript `<6.1` only.
- Toolchain at build time: Electron 45.6, electron-vite 6.0, Vite 8, Vitest 5, ESLint 10 — latest stable releases that work together.
- The app package is `"type": "module"`; main is bundled as ESM, the preload is forced to CommonJS (`out/preload/index.cjs`) — sandboxed preloads cannot be ES modules.
- Node scripts in `scripts/` run with Node's built-in TypeScript type stripping (`node scripts/x.ts`) — avoids a `tsx` dependency; Node 26 is pinned anyway.
- Three tsconfigs (`node`, `web`, `scripts`) plus a solution-style `tsconfig.json`; ESLint lists the three projects explicitly — main/renderer/scripts need different `lib`/`types`.
- `Quote` gets one extra field, `exchangeTimezone` — needed to find the first US-listed quote (`America/New_York` with a trading period) for market status.
- Trading-period ranges are half-open `[start, end)` — the 16:00 boundary is `after`, not `open`.
- Backoff: a cycle "fails" if any fetch hit HTTP 429 or a network/timeout error; after n consecutive failed cycles the next poll is in min(15 s·2^(n−1), 5 min) regardless of market status; a cycle without such errors resets it — matches the 15 s → 30 s → 60 s → 5 min sequence and retries quickly after a blip.
- "Not found" during a regular poll does not count as a failure and the last good quote is kept — a delisting should not slow polling of the rest.
- The footer "Updated" time only advances on a cycle without 429/network errors; otherwise it shows "⚠ retrying" — it means "last successful poll".
- Theme tokens are applied from `src/shared/theme.ts` to `:root` via CSSOM (`style.setProperty`) and switched on `prefers-color-scheme` changes — keeps the CSP at `style-src 'self'` with no `'unsafe-inline'`.
- Extra theme tokens beyond §6.9: `text`, `textMuted`, `border`, `track`, `hover`, `inputBg`, `accent` (all blue/gray) — the text ones are included in the WCAG AA test.
- Red/green detection: hex/rgb/hsl colors with saturation ≥ 25 % and hue < 20° or ≥ 335° (red) or 70–170° (green), plus red/green CSS color names; scanned in `src/`, `build/icon.svg` and `scripts/build-icons.ts` — catches literal values without flagging the approved orange.
- Market badge labels are `Open`, `Pre`, `After`, `Closed`; compact mode hides the header title — fits the 220 px header.
- A saved window position is used only if both top corners lie in some display's work area — a window hanging off a removed monitor resets to top-right.
- The window is shown after its first fit to content (1.5 s fallback) — avoids a visible 120 px → full-height jump on startup.
- Settings writes are debounced (250 ms) and flushed on quit — dragging the opacity slider or the window doesn't hammer the disk.
- Launch-at-login is only registered with the OS in packaged builds (the setting is still stored in dev) — unpackaged it would register the bare `electron.exe`.
- IPC messages are accepted only from the widget window's own `webContents`, and every argument is validated in main — defense in depth on top of the sandbox.
- Rows are keyed by symbol and updated in place — a 15 s poll never interrupts a hover or a drag.
- Input that fails the symbol syntax check (`^[A-Z0-9^][A-Z0-9^=.\-&]{0,23}$`) shows "⚠ Symbol not found" without a request; the watchlist is capped at 50 symbols — cheap guard against junk and runaway polling.
- The network error text is "⚠ Couldn't reach data source" — §6.9 says errors carry ⚠ + text.
- Volume uses one decimal for K/M/B/T and promotes on rounding (`1000` → `1.0K`, `999,950` → `1.0M`) — consistent with the brief's examples.
- The tray "Check for Updates…" item shows the window and runs the check; the result appears in the settings popover.
- Update checks are a stub in Milestone A ("Update checks run in installed builds only." when unpackaged) — §7.4 is Milestone B.
- `--user-data-dir` is applied explicitly with `app.setPath('userData', …)` and the single-instance lock is skipped in test modes — smoke runs must not collide with a running widget.
- Added `npm run smoke:ui` (`--smoke-ui=1|2`): drives the real UI with live data (add, invalid symbol, duplicate, drag reorder, hover ×, compact, opacity, position, close-to-tray), then restarts on the same user-data dir to check persistence — programmatic coverage for acceptance item 6.
- Smoke mode keeps the window hidden; screenshot and UI-check modes show it inactive — `capturePage` and real mouse hover need a painted window. Test modes print renderer warnings/errors to stderr.
- `npm run screenshots` writes four files (full and compact, each light and dark) with opacity forced to 100 % — the brief asked for three; dark compact is free.
- Fixture files are named after the symbol with characters outside `[A-Za-z0-9-]` removed (`^GSPC` → `GSPC.json`).
- App icon: navy rounded square with an Okabe-Ito sky-blue rising line; tray icons use a simplified 16 px glyph (colored on Windows, black template on macOS); rendered with `@resvg/resvg-js`, ICO assembled by `png-to-ico` from per-size renders (16–256 px) — crisp at every size, no red/green.
- Root `README.md` is written in Milestone A; the app README has dev commands and the disclaimer now, install/release docs follow in Milestone B.
- Uncaught exceptions and unhandled rejections are always handled in main: test modes print the mode's FAIL line (`SMOKE FAIL`, `SCREENSHOT FAIL`, `SMOKE-UI FAIL`) and exit 1, the normal app logs and keeps running — Electron's default blocking "Uncaught Exception" dialog must never appear (it also hangs automated runs).
- `Controller.win` returns null once the window or its webContents is destroyed, and IPC sender checks never throw — late renderer IPC during shutdown is ignored (regression-tested in `ipc-guard.test.ts` and `smoke:ui` phase 2).
- Footer shows data freshness as a relative age ("Updated just now" / "3m ago" / "2h ago"), re-rendered every 15 s between polls; the exact `HH:mm:ss` moved to a hover tooltip. Owner request 2026-12-07: freshness matters, not the clock time. Supersedes brief §6.2/§6.8 "Updated time: local HH:mm:ss".
