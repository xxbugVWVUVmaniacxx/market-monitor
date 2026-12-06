import { app } from 'electron';
import electronUpdater from 'electron-updater';
import type { UpdateInfo } from 'electron-updater';
import type { UpdateState } from '../shared/types';
import {
  LATEST_RELEASE_API_URL,
  UPDATE_FIRST_CHECK_MS,
  UPDATE_INTERVAL_MS,
  evaluateLatestRelease,
} from '../shared/updates';

const { autoUpdater } = electronUpdater;

/**
 * Update checks (§7.4). Skipped entirely when unpackaged (dev, smoke).
 * - Windows: electron-updater against GitHub Releases; downloads in the
 *   background and installs on quit.
 * - macOS (unsigned, so Squirrel.Mac cannot install): ask the GitHub API for
 *   the latest release and offer to open its page.
 */
export class Updater {
  private current: UpdateState = { kind: 'idle' };
  private wired = false;
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly onState: (s: UpdateState) => void) {}

  get state(): UpdateState {
    return this.current;
  }

  /** Schedule the first check (10 s) and periodic checks (6 h). */
  start(): void {
    if (!app.isPackaged) return;
    this.timers.push(setTimeout(() => void this.check(), UPDATE_FIRST_CHECK_MS));
    this.timers.push(setInterval(() => void this.check(), UPDATE_INTERVAL_MS));
  }

  stop(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }

  async check(): Promise<UpdateState> {
    if (!app.isPackaged) {
      return this.set({ kind: 'unsupported', message: 'Update checks run in installed builds only.' });
    }
    // A downloaded update is waiting for the next quit; nothing more to do.
    if (this.current.kind === 'ready' || this.current.kind === 'checking') return this.current;
    this.set({ kind: 'checking' });
    try {
      if (process.platform === 'win32') return await this.checkWindows();
      if (process.platform === 'darwin') return await this.checkMac();
      return this.set({ kind: 'unsupported', message: 'Updates are not supported on this platform.' });
    } catch (e) {
      console.error('Update check failed:', e);
      return this.set({ kind: 'error', message: "Couldn't check for updates." });
    }
  }

  private set(s: UpdateState): UpdateState {
    this.current = s;
    this.onState(s);
    return s;
  }

  private wireWindows(): void {
    if (this.wired) return;
    this.wired = true;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.logger = null; // errors are logged by the handler below
    autoUpdater.on('update-available', (info: UpdateInfo) => {
      this.set({ kind: 'available', message: `Downloading version ${info.version}…`, url: null });
    });
    autoUpdater.on('update-not-available', () => {
      this.set({ kind: 'up-to-date', message: `You're on the latest version (${app.getVersion()}).` });
    });
    autoUpdater.on('update-downloaded', () => {
      this.set({ kind: 'ready', message: 'Update ready — restart to install' });
    });
    autoUpdater.on('error', (e: Error) => {
      console.error('Auto-update error:', e);
      if (this.current.kind !== 'ready') this.set({ kind: 'error', message: "Couldn't check for updates." });
    });
  }

  private async checkWindows(): Promise<UpdateState> {
    this.wireWindows();
    const result = await autoUpdater.checkForUpdates();
    if (this.current.kind === 'checking') {
      // Events normally settle the state; fall back to the returned result.
      return this.set(
        result?.isUpdateAvailable
          ? { kind: 'available', message: `Downloading version ${result.updateInfo.version}…`, url: null }
          : { kind: 'up-to-date', message: `You're on the latest version (${app.getVersion()}).` },
      );
    }
    return this.current;
  }

  private async checkMac(): Promise<UpdateState> {
    const res = await fetch(LATEST_RELEASE_API_URL, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'market-monitor-ticker-widget' },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) {
      return this.set({ kind: 'up-to-date', message: 'No published release found.' });
    }
    if (!res.ok) throw new Error(`GitHub API HTTP ${res.status}`);
    return this.set(evaluateLatestRelease(await res.json(), app.getVersion()));
  }
}
