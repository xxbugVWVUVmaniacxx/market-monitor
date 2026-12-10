# Build brief: Ticker Widget v0.2.0 — sections with per-section time ranges

> Design artifact. Written 2026-12-09 after a planning session with the owner.
> Status: **approved by owner 2026-12-09** (incl. lowest-data intervals, focus-gated fetching, opt-in background updates).
> Audience: an autonomous coding agent working in the existing repo with no human in the loop.
> Builds on v0.1.0 (`docs/design/01-ticker-widget-build-prompt.md`, `docs/design/DECISIONS.md`). Everything in brief 01 still holds unless this brief changes it.

---

## 0. Your job

Replace the single flat watchlist with **sections**: named, collapsible, reorderable groups of tickers. Each section has its own **time range** (1D · 5D · 1M · 6M · 1Y) that drives the sparklines, the change/percent and the low/high bar of the rows inside it. The point: tickers in one section are compared on the same time range, independently of other sections.

Work autonomously. Do not ask questions; where this brief is silent, choose the simplest option consistent with it and add a line to `docs/design/DECISIONS.md` under a new `## v0.2 (sections)` heading.

**Single milestone.** Stop when §9 passes, push `main`, and report per §10. Do not tag or release; the orchestrator releases v0.2.0 after owner review.

---

## 1. Hard constraints

1. Repo: `C:\Users\justi\code\market-monitor` (public GitHub `xxbugVWVUVmaniacxx/market-monitor`, `origin` over SSH). Work on `main`. Push at the end (`git push origin main`, never force).
2. **Read `CLAUDE.md` first and follow it for every commit**: Conventional Commits, imperative, ≤72-char subject, atomic commits staged selectively, **no AI attribution footers**, `npm test && npm run lint` must pass before every commit, never `--no-verify`.
3. Do not create tags or releases, change repo settings, or add secrets.
4. Keep all v0.1 guarantees: security model (§7.5 of brief 01), deuteranopia-safe palette and non-color cues (§6.9 of brief 01; the owner is red-green colorblind), crash-safe IPC (`ipc-guard.ts`), test modes that never show error dialogs, relative-age footer (`formatAge`).
5. Windows 10 host, Node 26, Git Bash. macOS is covered by CI only.

---

## 2. Data model and settings migration

```ts
type RangeKey = '1D' | '5D' | '1M' | '6M' | '1Y';

interface Section {
  id: string;            // stable random id (crypto.randomUUID)
  name: string;          // 1–30 chars after trim
  range: RangeKey;       // default '1D'
  collapsed: boolean;    // default false
  symbols: string[];     // ordered, unique within the section
}

interface Settings {
  version: 2;
  sections: Section[];   // ordered top to bottom
  compact: boolean;
  opacity: number;
  launchAtLogin: boolean;
  bounds: { x: number; y: number } | null;
}
```

- **Migration v1 → v2** (pure, in `validateSettings`): v1 `symbols` become one section named `Watchlist`, range `1D`. Garbage stays garbage-tolerant: never throw, fill defaults, clamp, drop invalid entries.
- **Fresh install:** one empty section `Watchlist` (1D).
- **Limits:** at most 20 sections; at most 50 symbols per section; at most 100 distinct symbols overall. Same symbol may appear in several sections; not twice in one section.
- Empty or whitespace name on save → revert to the previous name (new sections: `Untitled`).

---

## 3. Data fetching per range

**Owner principle: minimize data transfer.** Use the coarsest interval that still draws a readable ~120 px sparkline, and refetch as rarely as possible. This is the baseline the owner will experiment from, so keep every interval and refresh age in one config object (`src/shared/ranges.ts`) that is trivial to change.

Yahoo chart endpoint as in brief 01 §4, with these range → interval mappings (measured live 2026-12-09; "wire" = gzipped bytes on the network):

| Range | Query | Points AAPL / BTC-USD | Wire AAPL / BTC-USD | vs. finer interval |
|---|---|---|---|---|
| 1D | `range=1d&interval=5m` (unchanged) | 79 / 17 | 2.4 / 1.1 KB | — |
| 5D | `range=5d&interval=60m` | 36 / 96 | 1.7 / 3.0 KB | 15m: 3.7 / 9.9 KB |
| 1M | `range=1mo&interval=1d` | 20 / 30 | 1.3 / 1.5 KB | 60m: 4.2 / 17.8 KB |
| 6M | `range=6mo&interval=1wk` | 28 / 28 | 1.6 / 1.5 KB | 1d: 4.4 / 5.9 KB |
| 1Y | `range=1y&interval=1wk` | 54 / 54 | 2.6 / 2.3 KB | 1d: 8.2 / 11.2 KB |

Send `Accept-Encoding: gzip` (Node's `fetch` decodes it). `chartPreviousClose` is identical across intervals for a given range, so coarser intervals do not change the baseline.

**Baseline for change:** `meta.chartPreviousClose` is the close just before the range starts (1D: yesterday's close; 1M: the close before the first day of the month window). Verified values for AAPL on 2026-12-09: price 352.27; chartPreviousClose 1D 354.05, 5D 350.95, 1M 350.69, 6M 290.55, 1Y 277.18. **`meta.previousClose` is absent for 6M/1Y**, so never rely on it outside 1D.

**Fetching strategy** (main process):

- **Fetch only while the widget window is focused (owner decision).** This gates every market-data request: live 1D polls, range history and symbol validation. (App update checks against GitHub are unaffected.) Use the `BrowserWindow` `focus`/`blur` events as the single source of truth (pure `FetchGate` state in `src/shared/`, unit-tested).
  - On **focus**: fetch immediately unless the last successful live poll is under 15 s old, then poll on the normal cadence (15 s market open / 5 min closed) while focus lasts. Any range series that is needed and past its max age is fetched at the same moment.
  - On **blur** (clicking into another app, hiding to tray, minimizing, sleep): stop all timers; let in-flight requests finish; start nothing new. Resume-from-sleep (`powerMonitor`) triggers a fetch only if the window is focused.
  - **Startup:** never fetch until the window gets focus. To avoid an empty widget, persist the last live snapshot (quotes + trading period + `updatedAt`) to `userData/live-cache.json` (atomic write, corrupt file discarded) and render it on startup with its true age.
  - Market badge keeps working unfocused: recompute it from the cached trading period against the clock every 15 s, no network.
  - Adding a symbol or switching a range can only happen through the focused window, so those fetches are allowed as usual.
  - **Opt-in background updates (owner decision).** A setting `backgroundUpdates: boolean` (default **false**) lets people keep the widget on their desktop while working in another window. When it is on and the window is unfocused **but visible**, poll conservatively: every **2 min** while the market is open, every **15 min** when closed (range history still only when needed and past max age). When the window is hidden to tray, minimized, or fully covered by other windows, nothing is fetched, setting or not. Visibility: hidden/minimized from `BrowserWindow` state (reliable); fully covered from the renderer's `document.visibilityState` via Chromium occlusion tracking (best effort; keep `backgroundThrottling` enabled), reported to main over IPC. Focus always switches back to the normal 15 s / 5 min cadence with the immediate catch-up fetch. Put both background cadences in the same config object as the range intervals.
  - UI for the setting: a small checkbox **"Keep updating in background"** in the settings popover (under the opacity slider), mirrored as a checkbox item in the tray menu. Saved in settings (add `backgroundUpdates` to the v2 schema; migration default false).
  - Test modes (smoke, smoke:ui, screenshots) run windows without focus: add an internal `--assume-focused` flag those runners pass, and a smoke step that runs **without** it and asserts zero network requests for 20 s, then simulates focus and asserts a fetch happens.

- **Live quotes:** unchanged 1D poll for every distinct symbol across all sections (15 s open / 5 min closed, backoff, concurrency 4). This supplies the live price, today's volume, and the 1D series.
- **Range history:** for each distinct `(symbol, range)` pair with range ≠ 1D in a non-collapsed section, fetch the range series and cache it keyed by `(symbol, range)`; sections sharing a pair share the cache. A cached series is reused until it is older than its **max age: 5D 60 min, 1M 6 h, 6M 24 h, 1Y 24 h**. Fetch only when a pair is first needed (section switched to that range, symbol added, section expanded) or its cache is past max age. Collapsed sections fetch nothing extra.
- **Persistent cache:** store range series on disk (`userData/range-cache.json`, atomic write, with `fetchedAt` per pair; drop entries unused for 7 days) so restarting the app does not refetch fresh data. A corrupt cache file is discarded silently.
- **No extra live requests:** the live price for every row comes from the existing 1D poll only. Range series are never polled on the 15 s cadence.
- **Live tail:** when rendering a non-1D row, replace the series' last point's value with the latest live price if the live quote is newer than that point, so the line's end moves every poll (for daily/weekly bars the last bar is the current day/week).
- **Data usage counter:** count bytes received per request type (live / range) for the session. Prefer the compressed size from `Content-Length`; fall back to the decoded body size and mark the total approximate. Show it in the settings popover: `Data this session: 1.2 MB (live 0.9 · ranges 0.3)`. This is the owner's measuring stick for later experiments.
- Rate-limit/backoff handling and "keep last good data" from v0.1 apply to range fetches too.
- Downsample any series to at most 120 points before sending it to the renderer (keep first/last points; simple bucket min/max or LTTB, your choice, unit-tested).

**Per-row derived values for a section's range** (pure functions in `src/shared/`, unit-tested):

- `change = price − baseline`, `changePct = change / baseline × 100`, with `baseline = chartPreviousClose` of that range's response.
- `low/high` = min of the bars' `low[]` / max of the bars' `high[]` (from `indicators.quote[0]`, same response, no extra data) including the live price. With coarse bars, closes alone would understate the real range.
- `volume` = today's volume (from the 1D quote), regardless of range. It does not pertain to non-1D ranges, so it is greyed out there (§4.3).

---

## 4. UI spec

### 4.1 Window header (unchanged layout plus one icon)

```
│ Market Monitor   ○ Closed      🗀  ⇲  ⚙  ×   │
```

- New **folder icon** (`🗀` or an inline SVG folder; must be `no-drag`, with tooltip "New section") left of the compact toggle. Click → creates a new empty section **at the top**, directly below the window header, with its name field already in edit mode (text selected). Enter or blur saves; Esc cancels creation (removes the new empty section).

### 4.2 Section header (full mode)

```
│ ▾ Tech                 +   1D 5D [1M] 6M 1Y   │
```

- `▾`/`▸` toggles collapse (saved). Collapsed sections show only their header.
- **Name:** double-click to rename inline. Enter saves, Esc cancels, blur saves.
- **`+`** (tooltip "Add ticker"): inserts an empty, focused input cell as the **first row** of that section (directly below its header); expands the section if collapsed. Enter validates and adds the symbol at the top of that section (same validation, spinner and "⚠ Symbol not found" / "⚠ Couldn't reach data source" messages as v0.1, shown inline in that cell). Esc or blur with empty text removes the cell. Duplicate within the section → flash the existing row and remove the cell. Only one add cell open at a time across the widget.
- **Range buttons:** a segmented control `1D 5D 1M 6M 1Y`; the selected one is shown with a filled background **and** bold text (not color alone). Click → section range changes, saved, data refetched for that section only.
- **Delete section:** an `×` appears on the section header when hovered (same as rows). Empty section → delete immediately. Section with tickers → the header turns into an inline confirm: `Delete "Tech" and its 4 tickers?  [Delete] [Cancel]`. Deleting the last remaining section is allowed; the widget then shows the empty state (§4.5).
- Header is a drag handle for **reordering sections** (insertion line between sections, saved). Section headers and rows must not be `-webkit-app-region: drag`; only the window header drags the window.
- Visual separation: a section header is a slim band (muted background token, ~26 px tall) so sections read as groups.

### 4.3 Rows inside a section

- Same row layout as v0.1 (brief 01 §6.2), but all of: sparkline, dotted baseline, ▲/▼ change, change %, and the low/high bar now reflect the **section's range** (§3).
- Show a small muted range tag after the percent so the number's meaning is explicit: `▲ +4.21 % · 1M` (also for 1D: `· 1D`).
- Day-range bar becomes the **range** low/high bar with labels `L` / `H` unchanged.
- **Grey out values that don't pertain to the section's range.** Rule: any value not computed for the section's range is shown in the muted text token with a tooltip saying what it is. Today that is only **volume** when the range is not 1D (tooltip: "Today's volume — not affected by the 1M range"). In 1D everything is normal. The muted token must still pass the existing ≥4.5:1 contrast test; greying is de-emphasis, not meaning-by-color.
- Sparklines keep **each row's own vertical scale** (owner decision: no shared axis).
- Rows can be dragged **within** a section (as today) and **between** sections. Dropping onto a section that already contains that symbol: cancel the drop and flash the existing row.
- Hover `×` on a row removes it from **that section only**.

### 4.4 Compact mode

- Section header becomes one thin line: `▾ Tech · 1M ▾` where `· 1M ▾` is a small dropdown (native `<select>` styled to the theme) to change the range; `+` and hover-× stay available. Name rename by double-click still works.
- Rows: `SYMBOL  price  ▲ +x.xx %` (range tag omitted in compact; the header shows it).
- Folder icon stays in the window header.

### 4.5 Footer and empty states

- The **bottom add box is removed** (adding happens via each section's `+`). Footer keeps only `Updated 3m ago` (tooltip with exact time) and `· ⚠ retrying` when applicable.
- While the window is **unfocused**, append a muted state so stale data reads as intentional, not broken; it disappears on focus:
  - background updates off: `· paused` (tooltip: "Prices update while the widget is focused. Click to refresh, or turn on Keep updating in background in settings.")
  - background updates on: `· every 2m` (or `· every 15m` when the market is closed; tooltip: "Updating slowly in the background. Click the widget for live updates.")
- Empty section: one muted line under its header: `Click + to add a ticker`.
- No sections at all: one muted line `Click 🗀 to create a section` (use the same icon as the header button).

### 4.6 Window sizing

Auto-fit height as today (clamp 120–800 px, scroll beyond). Section headers count toward the measured height.

---

## 5. IPC changes

Replace symbol-list IPC with section-aware calls, all validated in main and routed through the existing guard:

`createSection()` → returns id; `renameSection(id, name)`; `deleteSection(id)`; `setSectionRange(id, range)`; `setSectionCollapsed(id, collapsed)`; `reorderSections(ids)`; `addSymbol(sectionId, input)`; `removeSymbol(sectionId, symbol)`; `moveSymbol(fromSectionId, toSectionId, symbol, toIndex)`; `reorderSymbols(sectionId, symbols)`.

State pushed to the renderer contains, per section, the rows already computed for that section's range (series, baseline, change, changePct, low, high, volume, currency, name), so the renderer stays dumb.

---

## 6. Tests (Vitest, fixtures only)

Add fixtures for at least AAPL and BTC-USD for each non-1D range (extend `scripts/capture-fixtures.ts`; commit the JSON). Cover:

- Settings v1 → v2 migration (symbols → `Watchlist`), fresh-install default, limits (20 sections, 50 per section, 100 distinct), duplicate rules, name validation and revert, garbage input.
- Range → query mapping; max-age schedule; `(symbol, range)` dedupe across sections; collapsed sections not fetched; range series never refetched within max age (incl. after a simulated restart with the disk cache); corrupt cache discarded; 7-day eviction.
- Range math: change/pct vs `chartPreviousClose` per range, low/high from bar lows/highs including live price, volume stays daily and is flagged "not pertaining" for non-1D, live-tail replacement rule.
- Fetch gate states as a table-driven test: focused → 15 s / 5 min; unfocused + background off → nothing; unfocused + background on + visible → 2 min / 15 min; hidden, minimized or occluded → nothing regardless of the setting; switching states reschedules correctly; `backgroundUpdates` default false and migrated.
- Focus gate: with background updates off, no request of any kind while unfocused (live, range, resume-from-sleep); immediate fetch on focus unless the last poll is <15 s old; timers stopped on blur; live snapshot persisted and restored on startup without fetching; badge recomputed from cached trading period while unfocused.
- Data usage counter: per-type accumulation, Content-Length vs decoded fallback, formatting (`KB`/`MB`).
- Downsampling: ≤120 points, keeps first and last, preserves extremes.
- Section operations as pure reducers: create (at top), rename, delete, reorder, move symbol between sections (incl. duplicate rejection), add at top of section.
- Existing theme contrast and no-red/green scan must still pass with any new tokens (section header background, selected range button).

---

## 7. Smoke and UI checks

- `npm run smoke`: seed two sections in memory — `Tech` (5D: AAPL, MSFT) and `Macro` (1Y: SPY, BTC-USD) — and require rows with numeric prices and range-specific change in both; print `SMOKE OK {...}` including each section's range, AAPL's 5D changePct, and bytes received per type. Then restart against the same user-data dir and assert that **no range request is made** (cache hit), only live 1D requests.
- `npm run smoke:ui`: extend to cover: the "Keep updating in background" checkbox toggles and persists (and the footer switches between `· paused` and `· every 2m`/`· every 15m` while unfocused), create section via folder icon (name edit mode, Enter saves), rename via double-click, `+` add cell inserts at top and adds a ticker, invalid symbol shows the inline error, range button switch changes the rendered tag and data, collapse/expand persists, drag a row between sections, drag-reorder sections, delete non-empty section via inline confirm, v1 settings file migrates on startup, all persisted across restart. Keep the late-IPC crash check.
- `npm run screenshots`: write to `apps/ticker-widget/review/`:
  - `full-light.png`, `full-dark.png`: sections `Tech · 5D` (AAPL, MSFT, NVDA) and `Macro · 1Y` (SPY, ^GSPC, BTC-USD).
  - `compact-light.png`, `compact-dark.png`: same data.
  - `collapsed-light.png`: `Macro` collapsed.
  - `add-cell-light.png`: `Tech` with an open empty add cell.

---

## 8. Docs

- App README: describe sections, ranges, what change/low-high mean per range, how to add/rename/reorder/delete, compact mode behavior.
- `DECISIONS.md`: new `## v0.2 (sections)` heading with every choice you made.
- Bump `apps/ticker-widget/package.json` version to `0.2.0` (and root if it mirrors it) in its own `chore:` commit. No tag.

---

## 9. Acceptance criteria (this Windows machine)

1. [ ] `npm ci`, `npm run lint`, `npm run typecheck` clean (zero warnings).
2. [ ] `npm test` passes with the coverage in §6.
3. [ ] `npm run smoke` and `npm run smoke:ui` pass (live network).
4. [ ] `npm run screenshots` produces the six review images in §7.
5. [ ] `npm run dist:win` still produces the installer.
6. [ ] An existing v0.1 `settings.json` (symbols list) loads as one `Watchlist` section with the same order.
7. [ ] `main` pushed; GitHub CI green on both OSes (`gh run watch`).
8. [ ] Clean `git status`; every commit follows `CLAUDE.md`.

## 10. Report format

1. Acceptance checklist ✅/❌ with one line of evidence each.
2. Absolute paths of the review screenshots.
3. Pushed SHA and CI run URL with per-OS result.
4. Anything not verified, and every `DECISIONS.md` entry you added.

## 11. Out of scope

Changing the 1D live poll's interval or 15 s / 5 min cadence (a later experiment; only *when* it runs changes, via the focus gate), shared vertical scale across rows, overlay comparison charts, ranges beyond the five listed, per-row range overrides, multiple windows, alerts, sorting, pre/after-hours prices.
