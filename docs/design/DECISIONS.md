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

## Ticker Widget, Milestone B (2026-12-06)

- `electron` is pinned to an exact version (`45.6.1`) — electron-builder needs a fixed version and can't read the hoisted workspace install for a range.
- `electron-updater` is a devDependency bundled into `out/main` by electron-vite, and electron-builder packages only `out/**`, `build/tray*.png` and `package.json` (no `node_modules`) — avoids workspace-hoisting problems in electron-builder's dependency collection and keeps the app small.
- Windows ships one NSIS installer containing both x64 and arm64 (`arch: [x64, arm64]`, ~237 MB); it builds cleanly locally — the brief asks for arm64 when it builds; electron-updater handles the combined installer. Drop `arm64` to halve the download if size matters more.
- Artifact names have no spaces (`Ticker-Widget-Setup-<version>.exe`, `Ticker-Widget-<version>-<arch>.dmg|zip`) — GitHub rewrites spaces in asset names, which can break update metadata URLs.
- macOS sets `LSUIElement: true` — a menu-bar app with no Dock icon even before `app.dock.hide()` runs.
- macOS keeps `identity: null` as the brief specifies (no signing at all). Risk: Apple-silicon builds may then be reported as "damaged"; if `xattr -dr com.apple.quarantine` does not fix it, switch to ad-hoc signing (`identity: "-"`, still no certificate) — not verifiable on this Windows host.
- `release.yml` has a small `create-release` job (ubuntu, `gh release create --verify-tag --generate-notes`) before the Windows/macOS packaging matrix — two electron-builder jobs racing to create the same release can fail; both then upload into the existing non-draft release.
- `ci.yml` runs on pushes to `main` and on pull requests (not on every branch push), with `cancel-in-progress` per ref, `fail-fast: false` and the npm cache — no duplicate runs for PR branches, minimal macOS minutes, per-OS results kept.
- CI does not download the Electron binary (Electron 45 fetches it lazily on first launch; lint/typecheck/test/bundle never launch it) — saves time and bandwidth.
- The macOS update check uses the same schedule as Windows (10 s after start, then every 6 h) and treats HTTP 404 as "No published release found." (no releases yet, or the repo is still private); the "Open release page" button only opens URLs under this repo's releases page.
- electron-updater's own logger is turned off; update errors are logged once by the app — its default logger prints full HTTP headers on every failed check.
- Workflow and electron-builder configs are parsed and checked by `test/config.test.ts` (with the `yaml` devDependency) — actionlint isn't installed here, and this keeps the check in every CI run.
- Release instructions use `npm version <level> --no-git-tag-version` followed by a manual commit and annotated tag — inside an npm workspace `npm version` doesn't create the git commit and tag.

## Pre-release adjustments (owner decisions, 2026-12-06)

- Windows installer is x64 only (supersedes the combined x64 + arm64 installer): halves the download; ARM Windows PCs run x64 through emulation.
- macOS builds are ad-hoc signed (`identity: '-'`, no certificate) instead of fully unsigned: fully unsigned Apple-silicon builds are reported as "damaged". Hardened runtime stays off; still no notarization, so users allow it once via System Settings → Privacy & Security → Open Anyway (right-click → Open no longer works on macOS 15+).
- Repo made public before the first release so installers and update checks can reach GitHub Releases.

## v0.2 (sections)

Choices made where brief 02 (`02-sections-and-time-ranges-build-prompt.md`) was silent. Built 2026-12-09.

### Data and math

- 1D rows keep the v0.1 values: baseline `previousClose ?? chartPreviousClose`, low/high = the day's `regularMarketDayLow/High` widened by the live price — the 1D response already carries the exact day range; the bar-lows/highs rule is for the coarse 5D–1Y bars.
- Range low/high also include the closes, so a response without `low[]`/`high[]` still gets a range.
- Downsampling is bucketed min/max: first and last kept, the interior split into floor((max − 2) / 2) buckets, each contributing its lowest and highest point in time order — keeps every extreme, ≤ 120 points.
- The range cache stores the downsampled closes plus the full-response low/high (not the raw bars) — keeps `range-cache.json` small and nothing else needs the bars.
- While a range series is loading, the row shows the live price, "—" for the change and "Loading…" in place of the sparkline; the low/high bar is hidden.
- `· 1D` is shown as the range tag too, as the brief's example shows for every range.
- Volume is drawn in the normal text color in 1D (v0.1 drew it muted), so graying it out outside 1D is visible; outside 1D it is muted with the tooltip "Today's volume — not affected by the 1M range".

### Fetching

- The fetch gate starts closed (not focused, window not shown yet); the normal start shows and focuses the window, and that focus triggers the first fetch.
- When the gate switches to background, the next poll is due 2 min / 15 min after the last attempt (at once if already overdue); the background interval is never shorter than the current backoff.
- "Market open" for the background cadence means status `open`; pre/after-hours count as closed (as for v0.1's 5 min cadence).
- The market badge is recomputed every 15 s from the last known trading period (kept across cycles, persisted in `live-cache.json`); a status change also re-plans the next poll, because the cadence depends on it.
- Range staleness is checked after every live poll, on focus, on section changes and on expand, but a pair is fetched only when missing or past its max age — never on the 15 s cadence.
- Range fetch failures keep the last good series and back off per pair (15 s, 30 s, … 5 min); "not found" waits a full max age.
- Adding a ticker that another section already shows uses its live quote: no validation request.
- No full re-poll after adding a ticker (v0.1 polled everything): the validation request already returned a fresh quote — saves one request per symbol.
- Symbol validation only runs while the gate is open; it otherwise returns "Couldn't reach data source" (in practice unreachable, since adding needs a focused window).
- The window counts as hidden when `!isVisible() || isMinimized()`, re-read on `show`, `hide`, `minimize` and `restore`.
- `live-cache.json` is written after every live cycle (atomic, compact JSON, 1D sparklines included so the startup view is complete); `range-cache.json` after each batch of range fetches and on quit.
- A pair's `usedAt` is refreshed whenever an expanded section needs it; entries unused for 7 days are dropped on load and on every save.
- Corrupt cache files are ignored and overwritten by the next save (not renamed like a corrupt `settings.json`) — they hold no user data.
- Every market-data request goes through one `MarketData` object that counts requests started and bytes per type — the smoke gate check asserts on it.
- Data usage uses binary units (1 KB = 1024 B), one decimal, KB below 1 MB; the parts use the total's unit; a leading `≈` marks an approximate total and the tooltip explains it. Error responses are counted too. Yahoo sends no `Content-Length` for 1D responses (measured 2026-12-09), so the total is normally approximate.

### Settings

- Section ids must match `[A-Za-z0-9_-]{1,64}`; missing, invalid or duplicate ids get a new random id. Invalid names become `Untitled`; names over 30 characters are cut to 30.
- A v2 file with `sections: []` stays empty (the last section was deleted); a file with neither `sections` nor `symbols` gets the fresh-install `Watchlist`.
- Over the 100-distinct-symbol cap, validation drops the extra symbols in section order. Adding past a limit shows "⚠ Limit reached (50 per section, 100 in total)".
- The name editor saves on blur (also when the window loses focus); Enter on an empty name keeps the old name (`Untitled` for a new section).

### UI

- Folder icon is an inline SVG outline folder (`currentColor`), also used in the "Click … to create a section" hint — 🗀 is not reliably in Windows fonts.
- Section header: `▾ Name  +  1D 5D 1M 6M 1Y  ×`; the × keeps its slot at the far right and becomes visible on hover, so it never covers a range button.
- New theme tokens, neutral grays: `sectionBg` (`#EDEDF0` / `#2A2A2D`) for the header band and `selectedBg` (`#D1D1D6` / `#48484A`) for the selected range button (plus bold text). Tested pairs: text on band 14.6 / 12.8, muted on band 5.5 / 5.6, text on selected fill 11.2 / 8.2 (light / dark).
- The delete confirm says "1 ticker" / "N tickers".
- Tray item is "Keep Updating in Background" (title case like the other tray items).

### Tests and tooling

- `--assume-focused` also ignores real focus/blur events and renderer occlusion reports — test windows may sit behind other windows on the desktop; the UI check changes the gate directly to test the footer and the covered-window pause. Real Chromium occlusion is best effort and covered only by the gate unit tests.
- `npm run smoke` is three launches on one user-data dir: fetch (`SMOKE OK`), restart with no range request (`SMOKE CACHE OK`), and the gate check (`SMOKE GATE OK`), whose window is shown inactive so it is visible but unfocused, not trivially paused by being hidden. Focus is simulated by calling the same handler the window's `focus` event calls.
- The UI check dispatches the `blur` event for the empty add cell itself: Chromium fires no blur events in a window without OS focus.
- Test-mode flags `--sections=Name:RANGE:SYM,…;…`, `--collapsed=Name` and `--add-cell=Name` replace v0.1's `--symbols`.
- Range fixtures are named `SYMBOL-RANGE.json` (`AAPL-5D.json`); `npm run fixtures -- AAPL-5D …` captures only the named ones, so the v0.1 1D fixtures (and the tests pinned to their values) stay unchanged.
- The focus gate's orchestration lives in `src/main/live-data.ts` (no Electron imports) so it is unit-tested with the real poller and range fetcher, fake timers and temp cache files.
- Row text tokens must pass WCAG AA on the hover surface and section band, not just the panel (new contrast pairs in `theme.ts`). Light `up` #0072B2 → #006DAA (4.40 → 4.73:1 on hover), light `neutral` #6B6B70 → #68686D (4.50 → 4.70), dark `neutral` #8E8E93 → #98989D (4.27 → 4.85). Hue unchanged, so the deuteranopia-safe blue/orange pairing holds.
