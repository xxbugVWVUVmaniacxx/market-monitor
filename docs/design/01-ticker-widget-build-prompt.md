# Build brief: Ticker Widget v0.1.0 (market-monitor, app #1)

> Design artifact. Written 2026-12-06 after a planning session with the product owner.
> Status: **approved by owner 2026-12-06** (incl. deuteranopia-safe palette, §6.9; commit rules, `CLAUDE.md`).
> Audience: an autonomous coding agent that will build this in one pass with no human in the loop.
> Store a verbatim copy at `docs/design/01-ticker-widget-build-prompt.md` in the repo. Do not edit it.

---

## 0. Your job

Build a cross-platform (Windows + macOS) Electron desktop widget that shows a user-managed list of stock/asset tickers with live price, daily movement, an intraday sparkline, day range and volume. Ship it with tests, lint, CI, and a tag-triggered GitHub Actions release pipeline that produces a Windows installer and macOS DMGs.

Work autonomously. Do not ask questions; where this brief is silent, choose the simplest option consistent with it and record the choice in `docs/design/DECISIONS.md` (one line each: decision + reason).

You are done when every item in **§10 Acceptance criteria** passes. Report back with the checklist marked, the commands you ran, and anything you could not verify.

### Milestones

The work is split into two milestones. The owner reviews each one for alignment. **Stop at the end of Milestone A and report**; you will be told to continue.

- **Milestone A: working widget.** §3–§8, §9.4 (`dev`, `build`, `typecheck`, `lint`, `test`, `smoke`, `icons`, `fixtures`), §9.5, and acceptance items 1–4, 6, 8, 9. Also produce review screenshots (§9.5) at `apps/ticker-widget/review/` (gitignored): full mode light + dark and compact mode, each with `AAPL`, `SPY`, `BTC-USD`, `^GSPC`. Push `main` to `origin`. Report with the screenshot paths.
- **Milestone B: ship pipeline.** §9.1–§9.3, `dist:win`/`dist:mac` scripts, §9.6 install/release docs, §7.4 updates, acceptance items 5 and 7. Push `main`, then confirm the `ci.yml` run on GitHub passes on both OSes (`gh run watch` / `gh run view`). Do not tag; the orchestrator tags `v0.1.0` after owner approval.

---

## 1. Hard constraints

1. **Location:** `C:\Users\justi\code\market-monitor`. Already exists: `git init -b main` done, no commits yet, `CLAUDE.md` and this brief already in place. The widget lives at `apps/ticker-widget/`. Repo root is an umbrella for future market tools.
2. **GitHub:** private repo `xxbugVWVUVmaniacxx/market-monitor` exists and is set as `origin` (SSH, authenticated; `gh` CLI is logged in). Push `main` at the end of each milestone (plain `git push -u origin main`; never force-push). **Do not** create tags or releases, change repo visibility or settings, or add secrets.
3. **Do not** run interactive commands (no `npm create` wizards, no `git rebase -i`). Write config files by hand.
4. **No API keys, no accounts.** Data comes from Yahoo Finance's public chart endpoint (§4).
5. **No code signing.** Builds are unsigned. Wire config so signing can be enabled later through CI secrets, but leave it off.
6. Host OS is Windows 10, Node v26, git 2.56. You cannot build or run the macOS target locally; CI covers it. Make all code paths cross-platform (use `path`, no shell-specific scripts in npm scripts; use `cross-env` if env vars are needed).
7. **Commits follow the repo-root `CLAUDE.md`** (copy it in verbatim before your first commit; read it first). In short: Conventional Commits (`feat`, `fix`, `refactor`, `docs`, `test`, `chore`), imperative mood, subject ≤72 chars; atomic commits, staged selectively after checking `git status` and `git diff`; **no `Co-Authored-By` or other AI attribution footers**; run `npm test && npm run lint` before every commit; never `--no-verify`.
   Because tests and lint must pass before any commit, make the first commit only after the workspace, TypeScript, ESLint and Vitest are wired up and pass (a single trivial test is fine). On Windows PowerShell 5.1, `&&` is unavailable: run the two commands from Git Bash or one after the other.

---

## 2. Stack (decided)

| Concern | Choice |
|---|---|
| Runtime | Electron, latest stable at build time |
| Language | TypeScript, `strict: true`, everywhere (main, preload, renderer) |
| Build/dev | `electron-vite` (main / preload / renderer bundles) |
| Renderer UI | Vanilla TypeScript + plain CSS. No React/framework. Sparklines as inline SVG. |
| Packaging | `electron-builder` |
| Auto-update | `electron-updater` (Windows); manual check on macOS (§7.4) |
| Tests | Vitest |
| Lint | ESLint flat config + `typescript-eslint`; `tsc --noEmit` clean |
| CI | GitHub Actions |

Use npm (not pnpm/yarn). Use npm workspaces at the repo root with `apps/*` so future apps slot in.

---

## 3. Repo layout

```
market-monitor/
  CLAUDE.md                    # agent rules incl. commit guidelines (provided; copy verbatim)
  package.json                 # workspaces: ["apps/*"]; root scripts proxy to the app (incl. test, lint)
  .nvmrc                       # 26
  .gitignore                   # node_modules, out, dist, release, review, *.log
  README.md                    # umbrella: what this repo is, list of apps
  docs/design/
    01-ticker-widget-build-prompt.md   # this file, verbatim
    DECISIONS.md
  .github/workflows/
    ci.yml
    release.yml
  apps/ticker-widget/
    package.json
    electron.vite.config.ts
    electron-builder.yml
    tsconfig*.json
    eslint.config.js
    vitest.config.ts
    README.md                  # install, unsigned-app workarounds, dev commands, disclaimer
    build/                     # icons (generated, see §8)
    scripts/                   # icon generation, fixture capture
    src/
      main/                    # app lifecycle, window, tray, poller, settings, updater, IPC
      preload/                 # contextBridge typed API
      renderer/                # index.html, styles, UI modules
      shared/                  # pure logic + types, imported by main and renderer
    test/
      fixtures/                # captured Yahoo responses
```

Put all **pure logic** (parsing, math, formatting, market state, settings validation, poll interval choice, symbol normalization) in `src/shared/` with no Electron imports, so it is unit-testable.

---

## 4. Data source: Yahoo Finance chart endpoint

**Request** (one per symbol, issued from the **main process** only, never the renderer):

```
GET https://query1.finance.yahoo.com/v8/finance/chart/{SYMBOL}?range=1d&interval=5m&includePrePost=false
Header: User-Agent: Mozilla/5.0 (compatible; market-monitor/0.1)
```

URL-encode the symbol (`^GSPC`, `BTC-USD`, `EURUSD=X` must work). Use Node's built-in `fetch` with a 10 s timeout (`AbortSignal.timeout`).

**Response fields used** (verified live 2026-12-06 for AAPL):

```
chart.result[0].meta:
  symbol, shortName, currency,
  regularMarketPrice, previousClose, chartPreviousClose,
  regularMarketDayHigh, regularMarketDayLow, regularMarketVolume,
  regularMarketTime (epoch s), exchangeTimezoneName,
  currentTradingPeriod { pre, regular, post } each { start, end } epoch s
chart.result[0].timestamp[]                       # epoch s
chart.result[0].indicators.quote[0].close[]       # may contain nulls
chart.error                                       # non-null => invalid symbol
```

**Normalized type** (in `src/shared/types.ts`):

```ts
interface Quote {
  symbol: string;
  name: string;              // shortName ?? symbol
  currency: string;
  price: number;
  previousClose: number;     // previousClose ?? chartPreviousClose
  change: number;            // price - previousClose
  changePct: number;         // change / previousClose * 100
  dayHigh: number | null;
  dayLow: number | null;
  volume: number | null;
  marketTime: number;        // epoch ms
  sparkline: { t: number; c: number }[];   // nulls dropped
  tradingPeriod: { pre: Range; regular: Range; post: Range } | null;
}
```

Write `parseChartResponse(json): Quote` as a pure function. Throw a typed `SymbolNotFoundError` when `chart.error` is set or `result` is empty; throw `DataError` for missing price.

**Fixtures:** write `scripts/capture-fixtures.ts` that fetches AAPL, SPY, ^GSPC, BTC-USD, and one invalid symbol (`ZZZZNOTREAL`) and saves raw JSON into `test/fixtures/`. Run it once and commit the fixtures. Tests use fixtures only; no network in unit tests.

**Rate limiting:** fetch symbols with concurrency 4. On HTTP 429 or network error, keep the last good quote, and back off that poll cycle exponentially (15 s → 30 s → 60 s → max 5 min), resetting on success.

---

## 5. Polling and market status

- **Market status** is for the US equity market and is computed from the `currentTradingPeriod` of the first US-listed quote available (fallback: fetch `SPY` silently if the watchlist has none or is empty). Pure function `marketStatus(now, tradingPeriod) → 'pre' | 'open' | 'after' | 'closed'`. If `now` is outside all three ranges, it is `closed` (this also covers weekends and holidays).
- **Poll interval:** 15 s while status is `open`; 5 min otherwise. Pure function `pollIntervalMs(status, backoffLevel)`.
- Regular-session data only. Do not show pre/after-hours prices.
- Poll immediately on app start, on resume from sleep (`powerMonitor` `resume`), and right after a symbol is added.
- Poller lives in main; it pushes `{ quotes, status, updatedAt, errors }` to the renderer over IPC.

---

## 6. UI spec

### 6.1 Window

- Frameless (`frame: false`), `transparent: true` with a rounded, theme-colored panel inside, resizable: false.
- Normal z-order (NOT always-on-top). `skipTaskbar: true` on Windows; `app.dock.hide()` on macOS. The tray icon is how the user finds it.
- Draggable by the **header bar** only (`-webkit-app-region: drag`; all buttons/inputs inside it `no-drag`). Rows must stay `no-drag` so drag-to-reorder works.
- Width: 340 px full mode, 220 px compact mode. Height auto-fits content: renderer measures its content and asks main to `setContentSize` (clamp 120–800 px; scroll the list beyond that).
- Opacity: user setting 40–100 %, applied with `BrowserWindow.setOpacity`.
- Persist window position. On startup, if the saved position is not inside any current display's work area (laptop unplugged from monitor), reset to top-right of the primary display with a 24 px margin.
- Close button hides the window (does not quit). Quit is in the tray menu and the settings popover.

### 6.2 Layout (full mode)

```
┌──────────────────────────────────────────┐
│ Market Monitor      ● Open    ⇲  ⚙  ×    │  header (drag handle). ⇲ = compact toggle
├──────────────────────────────────────────┤
│ AAPL  Apple Inc.          345.87         │
│ ╱╲_╱╲__  (sparkline) ▼ −0.98  −0.28 %    │  blue/orange by sign + ▲/▼ (see §6.9)
│ L 344.27 ▕━━━━●━━━━━━▏ H 350.92  Vol 33.5M│  day-range bar, dot = current price
├──────────────────────────────────────────┤
│ … more rows …                            │
├──────────────────────────────────────────┤
│ [ Add symbol…                 ]          │  inline add box
│ Updated 10:42:15                         │  local time of last successful poll
└──────────────────────────────────────────┘
```

- **Sparkline:** inline SVG ~120×28, line of 5-min closes; dashed horizontal baseline at previous close; stroke `--up` if `change ≥ 0`, else `--down` (§6.9). Empty state if fewer than 2 points.
- **Day-range bar:** track from dayLow to dayHigh, dot at price. Hide if either is null or equal.
- **Market badge:** shape + label, never color alone. Open = filled ● in `--up`; Pre / After = half-filled ◐ in `--down`; Closed = hollow ○ in `--neutral`. The text label is always shown.
- **Hover a row** → an `×` appears at the row's right edge; click removes immediately (no confirm).
- **Drag to reorder** rows with native HTML5 drag and drop; show an insertion line; persist the new order.
- Non-USD quotes show the currency code in small text after the price.

### 6.3 Compact mode

One line per row: `SYMBOL  price  +x.xx %`. No sparkline, range or volume. The add box and the "Updated" footer remain. Toggle via header ⇲ button and tray menu; persisted.

### 6.4 Add box

- Enter submits. Trim, uppercase, reject empty and duplicates (silently focus the existing row by flashing it).
- Validate by fetching through main (`ipc: addSymbol`). While validating, disable the input and show a spinner. On `SymbolNotFoundError` show "⚠ Symbol not found" in small `--down`-colored text under the input for 3 s. On network error show "Couldn't reach data source".
- Any Yahoo symbol is allowed: stocks, ETFs, indices (`^GSPC`), crypto (`BTC-USD`), FX (`EURUSD=X`).

### 6.5 Empty state

Fresh install starts with **no symbols**. Show a one-line hint above the add box: "Add a ticker like AAPL, SPY or BTC-USD".

### 6.6 Settings popover (⚙)

Small panel inside the window (not a new window): opacity slider, "Launch at login" toggle, "Check for updates" button with result text, app version, data disclaimer line, Quit button.

### 6.7 Theme

Follow OS light/dark via `prefers-color-scheme`; update live when the OS changes. Use CSS custom properties for all colors. Use the system font stack; tabular numerals (`font-variant-numeric: tabular-nums`) for all numbers. Colors per §6.9.

### 6.8 Formatting (pure functions, unit-tested)

- Price: 2 decimals if |price| ≥ 1, else 4 decimals; thousands separators (`en-US`).
- Change: signed, 2 decimals (`+1.23`, `−0.98` using the real minus sign U+2212).
- Percent: signed, 2 decimals, ` %` suffix.
- Volume: compact (`950`, `12.3K`, `33.5M`, `1.2B`).
- Updated time: local `HH:mm:ss`.
- Direction glyph: `▲` for change > 0, `▼` for change < 0, `•` for exactly 0. Shown before the change value in both full and compact modes.

### 6.9 Color and accessibility (owner is red-green colorblind: deuteranopia)

- **Never use red vs green anywhere.** Up/down uses a blue/orange pair (Okabe-Ito based), which deuteranopes distinguish clearly.
- **Never rely on color alone.** Direction is also carried by ▲/▼ and the +/− sign; market status by shape + label; errors by ⚠ + text.
- Define tokens once in `src/shared/theme.ts` (exported so tests can read them) and emit them as CSS custom properties:

  | Token | Light (panel `#F7F7F8`) | Dark (panel `#1C1C1E`) |
  |---|---|---|
  | `--up` | `#0072B2` (4.8:1) | `#56B4E9` (7.4:1) |
  | `--down` | `#A65200` (5.1:1) | `#E69F00` (7.6:1) |
  | `--neutral` | `#6B6B70` (5.0:1) | `#8E8E93` (5.2:1) |

  Ratios are WCAG contrast against the panel color, computed 2026-12-06. All pass AA (≥4.5:1) for normal text.
- Unchanged values (`change === 0`) use `--neutral`.

---

## 7. Main-process features

### 7.1 Settings persistence

JSON at `app.getPath('userData')/settings.json`. Atomic write (write temp file, rename). Shape:

```ts
interface Settings {
  version: 1;
  symbols: string[];          // ordered
  compact: boolean;           // default false
  opacity: number;            // 0.4–1.0, default 0.95
  launchAtLogin: boolean;     // default false
  bounds: { x: number; y: number } | null;
}
```

`validateSettings(unknown): Settings` is pure: fills defaults, clamps values, drops invalid entries, never throws. A corrupt file yields defaults (and the corrupt file is renamed `settings.corrupt-<timestamp>.json`).

### 7.2 Tray / menu bar

- Windows: tray icon; left-click toggles window; right-click shows menu.
- macOS: menu-bar template icon (`*Template.png`, black + alpha); click shows menu.
- Menu: Show/Hide Widget, Compact Mode (checkbox), Launch at Login (checkbox), Check for Updates…, Quit.

### 7.3 Launch at login

`app.setLoginItemSettings({ openAtLogin })`. Default off. When launched at login, start with the window shown.

### 7.4 Updates

- Publish target: GitHub Releases (`electron-builder` `publish: github`, owner `xxbugVWVUVmaniacxx`, repo `market-monitor`; also set the `repository` field in `package.json`). Note: the repo is private for now and will be made public before the first release, so update checks only need to work against a public repo.
- **Windows:** `electron-updater`, check on startup (after 10 s) and every 6 h, auto-download, install on quit. Show "Update ready — restart to install" in the settings popover.
- **macOS (unsigned, so Squirrel.Mac cannot install):** query `https://api.github.com/repos/{owner}/{repo}/releases/latest`, compare semver to `app.getVersion()`, and if newer show "Update available" with a button that opens the release page via `shell.openExternal`.
- Skip all update checks when `!app.isPackaged`.

### 7.5 Security

`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. Preload exposes a typed, minimal API via `contextBridge` (e.g. `getState`, `addSymbol`, `removeSymbol`, `reorder`, `setCompact`, `setOpacity`, `setLaunchAtLogin`, `checkForUpdates`, `resizeToContent`, `hide`, `quit`, `onUpdate`). Strict CSP in `index.html` (`default-src 'self'`; no remote content; renderer makes no network requests). Validate every IPC argument in main. Single-instance lock: a second launch shows the existing window.

---

## 8. Icons

Create one SVG source (simple rising line chart glyph) in `apps/ticker-widget/build/icon.svg`. Add `scripts/build-icons.ts` using a devDependency rasterizer (`@resvg/resvg-js` or `sharp`) to generate: `build/icon.png` (1024), `build/icon.ico` (Windows, multi-size; `png-to-ico` is fine), tray `trayTemplate.png` + `trayTemplate@2x.png` (macOS), `tray.png` + `tray@2x.png` (Windows, colored). Commit the generated files so CI does not need to regenerate.

---

## 9. Packaging, CI, release

### 9.1 electron-builder

- `appId: com.marketmonitor.tickerwidget`, `productName: Ticker Widget`.
- Windows: `nsis`, per-user install (`perMachine: false`, `oneClick: true`), x64 (and arm64 if it builds cleanly in CI).
- macOS: `dmg` + `zip` (zip is needed for update metadata), `arch: [x64, arm64]`, `identity: null`, hardened runtime off.
- Output dir: `release/`.

### 9.2 `ci.yml`

On push and pull_request: matrix `windows-latest`, `macos-latest`; Node from `.nvmrc`; `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` (bundle only, no installer).

### 9.3 `release.yml`

On push of tags `v*`: matrix `windows-latest`, `macos-latest`; `npm ci`, tests, then `electron-builder --publish always` with `GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}`, `CSC_IDENTITY_AUTO_DISCOVERY: false`. `permissions: contents: write`. Release type: `release` (not draft). Include commented-out env lines for future signing secrets (`CSC_LINK`, `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`).

### 9.4 npm scripts (in `apps/ticker-widget`, proxied from root)

`dev`, `build`, `typecheck`, `lint`, `test`, `smoke`, `screenshots`, `dist:win`, `dist:mac`, `icons`, `fixtures`.

### 9.5 Smoke test (`npm run smoke`)

Builds the app, then launches Electron with `--smoke` and a temp `--user-data-dir`. In smoke mode the app: seeds the watchlist with `AAPL` and `BTC-USD` in memory, performs a real fetch, waits until the renderer reports (via IPC) that it rendered 2 rows with numeric prices, prints one line `SMOKE OK {"rows":2,"status":"...","AAPL":<price>}` to stdout and exits 0. Any failure or 30 s timeout prints `SMOKE FAIL <reason>` and exits 1. The window may be hidden (`show: false`) in smoke mode.

Also support `--screenshot <file.png>` with `--symbols <comma list>`, `--theme light|dark` (force via `nativeTheme.themeSource`) and `--compact`: render with live data, wait for all rows, save `webContents.capturePage()` as PNG, exit. Wrap it as `npm run screenshots`, which writes the Milestone A review set into `apps/ticker-widget/review/`.

### 9.6 READMEs

- `apps/ticker-widget/README.md`: what it does, screenshot placeholder, install from Releases, **unsigned-app workarounds** (Windows SmartScreen: "More info" → "Run anyway"; macOS: right-click the app → Open, or `xattr -dr com.apple.quarantine "/Applications/Ticker Widget.app"`), how updates behave per OS, dev commands, how to cut a release (`npm version patch` in the app, push tag), and this disclaimer: "Data from Yahoo Finance's unofficial public endpoint. It may be delayed, incomplete, or stop working. For personal informational use only. Not investment advice."
- Root `README.md`: one paragraph on the umbrella repo + table of apps.

---

## 10. Acceptance criteria (all must pass on this Windows machine)

1. [ ] `npm ci` at repo root succeeds from a clean clone.
2. [ ] `npm run lint` and `npm run typecheck` exit 0 with zero warnings.
3. [ ] `npm test` passes, with tests covering: `parseChartResponse` (each fixture, plus invalid symbol and nulls in closes), change/percent math, all formatters (including negatives, sub-$1 prices, volume thresholds), `marketStatus` (pre/open/after/closed/weekend boundaries), `pollIntervalMs` incl. backoff cap, `validateSettings` (defaults, clamping, garbage input), symbol normalization, semver compare, direction glyph, and a **theme test** that computes the WCAG contrast of every `theme.ts` text token against its panel color and fails below 4.5:1. Also grep-assert that no CSS or TS source contains red/green hex values or the words `red`/`green` as color values.
4. [ ] `npm run smoke` prints `SMOKE OK …` and exits 0 (live network).
5. [ ] `npm run dist:win` produces an NSIS `.exe` in `apps/ticker-widget/release/`.
6. [ ] Manual launch (`npm run dev`) shows: empty-state hint; adding `AAPL` renders a full row with sparkline and range bar; adding `NOTATICKER1` shows "Symbol not found"; remove via hover ×; reorder via drag persists across restart; compact toggle persists; opacity persists; window position persists; close hides to tray, tray brings it back. Verify what you can programmatically (e.g. extend smoke mode or add a `--smoke-ui` check); list anything verified only by reasoning.
7. [ ] Workflow YAML files are valid (parse them; `actionlint` if available).
8. [ ] `docs/design/01-ticker-widget-build-prompt.md` (verbatim) and `docs/design/DECISIONS.md` exist.
9. [ ] Clean `git status`; every commit follows `CLAUDE.md` (Conventional Commits, ≤72-char imperative subject, atomic, no AI attribution footers).

---

## 11. Out of scope for v0.1 (do not build)

Always-on-top / pin, pre- and after-hours prices, stale-row dimming, price alerts, news, multiple watchlists, sorting by % change, charts beyond the sparkline, Linux builds, code signing, telemetry, LICENSE file (owner will choose).

---

## 12. Report format

Reply with:
1. Acceptance checklist with ✅/❌ per item and one line of evidence each.
2. Commands the owner runs to try it: `npm run dev` from repo root.
3. The pushed commit SHA, and (Milestone B) the GitHub Actions run URL and its result per OS.
4. Anything unverified (macOS behavior), and every entry you added to `DECISIONS.md`.
