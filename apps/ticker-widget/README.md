# Ticker Widget

A small, frameless desktop widget for Windows and macOS that shows your watchlist. It lives in the tray (Windows) or menu bar (macOS).

> _Screenshot placeholder._ `npm run screenshots` renders full and compact mode, light and dark, into `apps/ticker-widget/review/`.

## What it shows

- One row per symbol: symbol, name, last price (with the currency code if not USD), daily change and percent, a 5-minute intraday sparkline with a dashed previous-close line, the day's low–high range with a dot at the current price, and volume.
- Direction is never color-only: ▲ / ▼ and the +/− sign, plus a blue (up) / orange (down) pair that stays distinct with red-green color blindness. Unchanged values are gray.
- US market status in the header: ● Open, ◐ Pre / After, ○ Closed.
- Footer: an add box (type a symbol, press Enter) and data freshness as a relative age: "Updated just now", "Updated 3m ago", "Updated 2h ago". It refreshes every 15 seconds; hover it for the exact time of the last successful update. "⚠ retrying" appears while the data source can't be reached.
- Any Yahoo Finance symbol works: stocks (`AAPL`), ETFs (`SPY`), indices (`^GSPC`), crypto (`BTC-USD`), FX (`EURUSD=X`).
- Hover a row and click × to remove it; drag rows to reorder. ⇲ toggles compact mode (one line per symbol), ⚙ opens settings (opacity, launch at login, check for updates, quit).
- Prices refresh every 15 seconds while the US market is open and every 5 minutes otherwise. Regular-session data only.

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
npm run smoke        # build, launch with live data, expect "SMOKE OK ..."
npm run smoke:ui     # build, drive the UI end to end, restart, check persistence
npm run screenshots  # build, write review PNGs to apps/ticker-widget/review/
npm run dist:win     # build the Windows NSIS installer into apps/ticker-widget/release/
npm run dist:mac     # build macOS DMG + zip (run on a Mac)
npm run icons        # regenerate build/ icons from build/icon.svg
npm run fixtures     # re-capture Yahoo responses into test/fixtures/
```

Layout: `src/main` (lifecycle, window, tray, poller, settings, updater, IPC), `src/preload` (typed `window.ticker` API), `src/renderer` (vanilla TypeScript + CSS UI), `src/shared` (pure, unit-tested logic and types). Settings live in `settings.json` in the app's user-data folder.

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
