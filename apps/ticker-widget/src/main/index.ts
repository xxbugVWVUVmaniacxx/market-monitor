import path from 'node:path';
import { app, nativeTheme, powerMonitor } from 'electron';
import { parseCli } from '../shared/cli';
import { defaultSettings } from '../shared/settings';
import { Controller } from './controller';
import { out, runScreenshot, runSmoke, runUiCheck } from './harness';
import { registerIpc } from './ipc';
import { SettingsStore } from './settings-store';
import { AppTray } from './tray';
import { fetchQuote } from './yahoo-client';

const cli = parseCli(process.argv);
if (cli.userDataDir) app.setPath('userData', path.resolve(cli.userDataDir));

const testMode = cli.smoke || cli.smokeUi !== null || cli.screenshot !== null;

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

function createStore(): SettingsStore {
  if (cli.smoke) {
    // Smoke: in-memory watchlist, nothing persisted.
    return new SettingsStore(null, { ...defaultSettings(), symbols: ['AAPL', 'BTC-USD'] });
  }
  if (cli.screenshot) {
    return new SettingsStore(null, {
      ...defaultSettings(),
      opacity: 1,
      compact: cli.compact,
      symbols: cli.symbols ?? ['AAPL', 'SPY', 'BTC-USD', '^GSPC'],
    });
  }
  return new SettingsStore(path.join(app.getPath('userData'), 'settings.json'));
}

function start(): void {
  if (cli.theme) nativeTheme.themeSource = cli.theme;
  if (process.platform === 'darwin') app.dock?.hide();

  const ctrl = new Controller({
    store: createStore(),
    fetchQuote: (s) => fetchQuote(s),
    applyLoginItem: app.isPackaged && !testMode,
  });
  registerIpc(ctrl);

  app.on('second-instance', () => ctrl.showWindow());
  app.on('before-quit', () => ctrl.shutdown());
  app.on('window-all-closed', () => {
    // Keep running in the tray.
  });
  powerMonitor.on('resume', () => void ctrl.poller.pollNow());

  const win = ctrl.createWindow();
  if (!cli.smoke) {
    ctrl.tray = new AppTray({
      isWindowVisible: () => ctrl.win?.isVisible() ?? false,
      toggleWindow: () => ctrl.toggleWindow(),
      getSettings: () => ctrl.store.get(),
      setCompact: (on) => ctrl.setCompact(on),
      setLaunchAtLogin: (on) => ctrl.setLaunchAtLogin(on),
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
    // Screenshot and UI checks need a painted, visible (but unfocused) window.
    if (!cli.smoke) win.once('ready-to-show', () => win.showInactive());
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

  ctrl.poller.start();

  if (cli.smoke) void runSmoke(ctrl);
  else if (cli.screenshot) void runScreenshot(ctrl, path.resolve(cli.screenshot));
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
