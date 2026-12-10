# Ticker Widget

A small, frameless desktop widget for Windows and macOS that shows your tickers, grouped into sections. It lives in the tray (Windows) or menu bar (macOS).

> _Screenshot placeholder._ `npm run screenshots` renders full and compact mode (light and dark), a collapsed section and an open add cell into `apps/ticker-widget/review/`.

## What it shows

- **Sections**: named, collapsible groups of tickers, each with its own **time range**: 1D · 5D · 1M · 6M · 1Y. Tickers in one section are compared on the same range, independently of other sections. The same ticker can sit in several sections (for example in a 1D and a 1Y section).
- One row per ticker: symbol, name, last price (with the currency code if not USD), change and percent with a small range tag (`▲ +4.21 % · 1M`), a sparkline for the range with a dotted baseline, the range's low–high bar with a dot at the current price, and today's volume.
- Direction is never color-only: ▲ / ▼ and the +/− sign, plus a blue (up) / orange (down) pair that stays distinct with red-green color blindness. Unchanged values are gray.
- US market status in the header: ● Open, ◐ Pre / After, ○ Closed.
- Footer: data freshness as a relative age ("Updated just now", "Updated 3m ago"); hover it for the exact time. "⚠ retrying" appears while the data source can't be reached. While the widget is not focused it adds "· paused" (or "· every 2m" / "· every 15m" with background updates on), so older prices read as intentional.
- Any Yahoo Finance symbol works: stocks (`AAPL`), ETFs (`SPY`), indices (`^GSPC`), crypto (`BTC-USD`), FX (`EURUSD=X`).

### What the numbers mean per range

| Range | Sparkline | Change and % are measured from | Low / high bar |
|---|---|---|---|
| 1D | 5-minute prices today | the previous close | today's low and high |
| 5D | hourly prices, last 5 trading days | the close before those 5 days | lowest low / highest high of the hourly bars |
| 1M | daily closes, last month | the close before the month starts | lowest low / highest high of the daily bars |
| 6M | weekly closes, last 6 months | the close before the 6 months start | lowest low / highest high of the weekly bars |
| 1Y | weekly closes, last year | the close before the year starts | lowest low / highest high of the weekly bars |

The current price is always the live price, and it is included in the low/high and the end of the sparkline. **Volume is always today's volume.** It doesn't belong to the 5D–1Y ranges, so there it is grayed out; hover it for an explanation. Each row keeps its own vertical scale.

### Working with sections

- **New section:** click the folder icon in the header. The section appears at the top with its name selected: type a name and press Enter (Esc cancels).
- **Rename:** double-click a section's name. Enter or clicking elsewhere saves, Esc cancels. An empty name keeps the old one.
- **Add a ticker:** click **+** on the section header, type a symbol, press Enter. It is added at the top of that section. Esc (or leaving the box empty) closes the input.
- **Change the range:** click 1D, 5D, 1M, 6M or 1Y on the section header. The selected range has a filled background and bold text.
- **Collapse / expand:** click ▾ / ▸. Collapsed sections show only their header and fetch no extra data.
- **Reorder:** drag a section by its header; drag rows within a section or into another one. Dropping a ticker on a section that already has it does nothing and highlights the existing row.
- **Remove:** hover a row and click × to remove it from that section only. Hover a section header and click × to delete the section; if it has tickers, confirm with **Delete** (or **Cancel**). Deleting the last section is allowed; click the folder icon to start again.
- **Compact mode** (⇲): one line per ticker (`SYMBOL  price  ▲ +x.xx %`); the section header becomes `▾ Tech · 1M ▾`, where `1M ▾` is a dropdown to change the range. **+**, ×, rename and the folder icon still work.
- ⚙ opens settings: opacity, "Keep updating in background", launch at login, check for updates, the data used this session, and quit.

### When it fetches data

The widget is built to transfer as little data as possible:

- **Prices update only while the widget is focused** (click it): every 15 seconds while the US market is open, every 5 minutes otherwise. Clicking the widget fetches right away (unless the last update is under 15 seconds old). After a restart it shows the last prices it had, with their true age, until you click it.
- **Keep updating in background** (settings or tray menu, off by default): while the widget is visible but another window is focused, prices update every 2 minutes while the market is open and every 15 minutes otherwise. Hidden, minimized or fully covered, it never fetches.
- **5D–1Y history** is fetched once per ticker and range, then reused until it is older than 60 minutes (5D), 6 hours (1M) or 24 hours (6M, 1Y), also across restarts. Only the live price is refreshed on the 15-second cycle.
- Settings shows the bytes received this session, e.g. `Data this session: 1.2 MB (live 0.9 · ranges 0.3)`. "≈" means some responses had no size header and their unpacked size was counted, so the real transfer was smaller.
- Regular-session data only. Update checks against GitHub are separate and not affected.

## Install

Download the latest installer from [Releases](https://github.com/xxbugVWVUVmaniacxx/market-monitor/releases):

| OS | File |
|---|---|
| Windows 10/11 (x64; ARM PCs run it via emulation) | `Ticker-Widget-Setup-<version>.exe`: per-user install, no admin rights needed |
| macOS, Apple silicon | `Ticker-Widget-<version>-arm64.dmg` |
| macOS, Intel | `Ticker-Widget-<version>-x64.dmg` |

### The app is unsigned: first-launch workarounds

The builds are not code-signed, so the OS warns the first time you open them.

- **Windows (SmartScreen):** when "Windows protected your PC" appears, click **More info**, then **Run anyway**.
- **macOS (Gatekeeper):** the builds are ad-hoc signed but not notarized. Allow the app once:
  1. Open the DMG and drag **Ticker Widget** to Applications.
  2. Open the app. When macOS warns that it can't verify the app, click **Done** (not Move to Trash).
  3. Open **System Settings → Privacy & Security**, scroll to **Security**, and click **Open Anyway** next to *"Ticker Widget" was blocked…*. Confirm with your password or Touch ID.
  4. Open the app again and click **Open Anyway** in the dialog. After this it opens normally.

  On macOS 14 Sonoma and earlier, **right-click the app → Open** also works. On macOS 15 Sequoia and later it no longer does, so use the steps above.

  If **Open Anyway** doesn't appear, or macOS says the app "is damaged", run this in Terminal. It clears the downloaded-from-internet flag for this app only:

  ```sh
  xattr -dr com.apple.quarantine "/Applications/Ticker Widget.app"
  ```

  Don't turn off Gatekeeper for the whole system; it isn't needed.

The widget has no Dock or taskbar icon: use the tray / menu-bar icon to show or hide it, toggle compact mode, set launch at login, check for updates or quit.

## Updates

- **Windows:** the app checks GitHub Releases 10 seconds after startup and every 6 hours, downloads new versions in the background and installs them when you quit. Settings shows "Update ready — restart to install" when one is waiting. "Check for updates" in settings or the tray menu checks right away.
- **macOS:** unsigned apps can't update themselves. The app checks the latest GitHub release on the same schedule. When a newer version exists, settings shows "Update available" with a button that opens the release page; download the new DMG and replace the app.
- Development builds (`npm run dev`) never check for updates.

## Development

From the repo root (Node 26, see `.nvmrc`):

```sh
npm ci
npm run dev          # start the app with hot reload
npm test             # unit tests (fixtures only, no network)
npm run lint         # ESLint, zero warnings allowed
npm run typecheck    # tsc --noEmit for main/preload, renderer and scripts
npm run build        # bundle into apps/ticker-widget/out/
npm run smoke        # build, launch with live data: fetch, restart from cache, focus gate
npm run smoke:ui     # build, drive the UI end to end (from a v0.1 settings file), restart, check persistence
npm run screenshots  # build, write review PNGs to apps/ticker-widget/review/
npm run dist:win     # build the Windows NSIS installer into apps/ticker-widget/release/
npm run dist:mac     # build macOS DMG + zip (run on a Mac)
npm run icons        # regenerate build/ icons from build/icon.svg
npm run fixtures     # re-capture Yahoo responses into test/fixtures/
```

Layout: `src/main` (lifecycle, window, tray, fetch gate and polling, range history, settings, updater, IPC), `src/preload` (typed `window.ticker` API), `src/renderer` (vanilla TypeScript + CSS UI), `src/shared` (pure, unit-tested logic and types). Range intervals, cache ages and background cadences are all in one object, `src/shared/ranges.ts`.

The app's user-data folder holds `settings.json` (sections and preferences; v0.1 files are migrated to one "Watchlist" section on first start), `live-cache.json` (the last prices, shown on startup) and `range-cache.json` (5D–1Y history). Deleting the two cache files is safe.

CI (`.github/workflows/ci.yml`) runs lint, typecheck, tests and the bundle build on Windows and macOS for every push to `main` and every pull request.

## Cutting a release

1. Make sure `main` is green in CI.
2. Bump the version in the app and tag it. From `apps/ticker-widget`:

   ```sh
   npm version patch --no-git-tag-version   # or minor / major; updates package.json and the root package-lock.json
   git commit -am "chore: release v0.1.1"   # use the new version
   git tag -a v0.1.1 -m v0.1.1
   ```

   (Inside an npm workspace, `npm version` does not create the git commit and tag itself, so do those two steps by hand.)
3. Push the commit, then the tag:

   ```sh
   git push origin main
   git push origin v0.1.1
   ```

4. The tag starts `.github/workflows/release.yml`. It creates the GitHub release, then builds the Windows installer and the macOS DMGs and zips on GitHub-hosted runners and uploads them with the update metadata (`latest.yml`, `latest-mac.yml`). Updates only work once the repository is public.

### Signing (currently off)

Builds are unsigned. To enable signing later, add the repository secrets (`CSC_LINK`, `CSC_KEY_PASSWORD`, and for Apple notarization `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`). Then uncomment the matching lines in `release.yml`, and for macOS replace the ad-hoc `identity: '-'` with your signing identity (or remove it) and turn `hardenedRuntime` back on in `electron-builder.yml`.

## Disclaimer

Data from Yahoo Finance's unofficial public endpoint. It may be delayed, incomplete, or stop working. For personal informational use only. Not investment advice.
