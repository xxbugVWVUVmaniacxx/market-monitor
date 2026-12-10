import path from 'node:path';
import { app, nativeTheme, powerMonitor } from 'electron';
import { parseCli } from '../shared/cli';
import type { SeedSection } from '../shared/cli';
import { defaultSettings, randomId } from '../shared/settings';
import type { Settings } from '../shared/types';
import { Controller } from './controller';
import { out, runScreenshot, runSmoke, runUiCheck } from './harness';
import { registerIpc } from './ipc';
import { MarketData } from './market-data';
import { SettingsStore } from './settings-store';
import { AppTray } from './tray';

const cli = parseCli(process.argv);
if (cli.userDataDir) app.setPath('userData', path.resolve(cli.userDataDir));

const testMode = cli.smoke !== null || cli.smokeUi !== null || cli.screenshot !== null;

/** Result-line prefix the runner scripts look for in each test mode. */
function failPrefix(): string {
  if (cli.smokeUi !== null) return `SMOKE-UI FAIL phase ${cli.smokeUi}:`;
  if (cli.screenshot) return 'SCREENSHOT FAIL';
  return 'SMOKE FAIL';
}

// Registering these handlers also stops Electron from showing its blocking
// "Uncaught Exception" dialog. Automated runs fail fast with a result line;
// the normal app logs and keeps running.
function onFatal(kind: string, err: unknown): void {
  const detail = err instanceof Error ? (err.stack ?? err.message) : String(err);
  if (testMode) {
    console.error(`[${kind}] ${detail}`);
    out(`${failPrefix()} ${kind}: ${err instanceof Error ? err.message : String(err)}`, 1);
  } else {
    console.error(`[${kind}]`, detail);
  }
}
process.on('uncaughtException', (err) => onFatal('uncaught exception', err));
process.on('unhandledRejection', (reason) => onFatal('unhandled rejection', reason));

/** Smoke default: Tech (5D: AAPL, MSFT) and Macro (1Y: SPY, BTC-USD). */
const SMOKE_SECTIONS: SeedSection[] = [
  { name: 'Tech', range: '5D', symbols: ['AAPL', 'MSFT'] },
  { name: 'Macro', range: '1Y', symbols: ['SPY', 'BTC-USD'] },
];

/** Screenshot default: Tech (5D: AAPL, MSFT, NVDA) and Macro (1Y: SPY, ^GSPC, BTC-USD). */
const SCREENSHOT_SECTIONS: SeedSection[] = [
  { name: 'Tech', range: '5D', symbols: ['AAPL', 'MSFT', 'NVDA'] },
  { name: 'Macro', range: '1Y', symbols: ['SPY', '^GSPC', 'BTC-USD'] },
];

function seeded(seed: SeedSection[], extra: Partial<Settings> = {}): Settings {
  return {
    ...defaultSettings(),
    ...extra,
    sections: seed.map((s) => ({ id: randomId(), ...s, collapsed: cli.collapsed.includes(s.name) })),
  };
}

function createStore(): SettingsStore {
  // Smoke and screenshots: sections in memory, settings never persisted.
  if (cli.smoke) return new SettingsStore(null, seeded(cli.sections ?? SMOKE_SECTIONS));
  if (cli.screenshot) {
    return new SettingsStore(null, seeded(cli.sections ?? SCREENSHOT_SECTIONS, { opacity: 1, compact: cli.compact }));
  }
  return new SettingsStore(path.join(app.getPath('userData'), 'settings.json'));
}

function start(): void {
  if (cli.theme) nativeTheme.themeSource = cli.theme;
  if (process.platform === 'darwin') app.dock?.hide();

  const data = new MarketData();
  const userData = app.getPath('userData');
  const ctrl = new Controller({
    store: createStore(),
    data,
    usage: () => data.usage.totals(),
    applyLoginItem: app.isPackaged && !testMode,
    assumeFocused: cli.assumeFocused,
    liveCacheFile: path.join(userData, 'live-cache.json'),
    rangeCacheFile: path.join(userData, 'range-cache.json'),
  });
  registerIpc(ctrl);

  app.on('second-instance', () => ctrl.showWindow());
  app.on('before-quit', () => ctrl.shutdown());
  app.on('window-all-closed', () => {
    // Keep running in the tray.
  });
  powerMonitor.on('resume', () => ctrl.onResume());

  const win = ctrl.createWindow();
  if (!cli.smoke) {
    ctrl.tray = new AppTray({
      isWindowVisible: () => ctrl.win?.isVisible() ?? false,
      toggleWindow: () => ctrl.toggleWindow(),
      getSettings: () => ctrl.store.get(),
      setCompact: (on) => ctrl.setCompact(on),
      setLaunchAtLogin: (on) => ctrl.setLaunchAtLogin(on),
      setBackgroundUpdates: (on) => ctrl.setBackgroundUpdates(on),
      checkForUpdates: () => {
        ctrl.showWindow();
        void ctrl.checkForUpdates();
      },
      quit: () => ctrl.quit(),
    });
  }

  if (testMode) {
    // Surface renderer warnings/errors (e.g. CSP violations) on stderr.
    win.webContents.on('console-message', (d) => {
      if (d.level === 'warning' || d.level === 'error') console.error(`[renderer ${d.level}] ${d.message}`);
    });
    // Screenshot, UI and gate checks need a painted, visible window that never takes focus.
    if (!cli.smoke || cli.smoke === 'gate') win.once('ready-to-show', () => win.showInactive());
  } else {
    ctrl.showOnFirstFit = true;
    win.once('ready-to-show', () => {
      setTimeout(() => {
        if (ctrl.showOnFirstFit) ctrl.showWindow();
        ctrl.showOnFirstFit = false;
      }, 1500);
    });
    ctrl.applyLoginItem();
    ctrl.updater.start();
  }

  // Nothing is fetched until the window is focused (or --assume-focused).
  ctrl.start();

  if (cli.smoke) void runSmoke(ctrl, data, cli.smoke);
  else if (cli.screenshot) void runScreenshot(ctrl, path.resolve(cli.screenshot), cli.addCell);
  else if (cli.smokeUi !== null) void runUiCheck(ctrl, cli.smokeUi);
}

if (!testMode && !app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app
    .whenReady()
    .then(start)
    .catch((e: unknown) => {
      console.error(e);
      if (testMode) out(`${failPrefix()} startup error: ${String(e)}`, 1);
    });
}
