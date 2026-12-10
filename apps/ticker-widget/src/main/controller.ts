import { app } from 'electron';
import type { BrowserWindow } from 'electron';
import { classifyError } from '../shared/errors';
import type { GateInputs } from '../shared/fetch-gate';
import { IPC } from '../shared/ipc';
import { isRangeKey } from '../shared/ranges';
import * as ops from '../shared/sections';
import type { OpResult, SectionError } from '../shared/sections';
import { clampOpacity, isSectionId, randomId } from '../shared/settings';
import { normalizeSymbol } from '../shared/symbols';
import { isReleasePageUrl } from '../shared/updates';
import type {
  AddSymbolResult,
  AppState,
  Quote,
  RenderReport,
  Settings,
  UpdateState,
  UsageTotals,
  WindowPosition,
} from '../shared/types';
import { LiveData } from './live-data';
import type { MarketDataSource } from './market-data';
import type { Poller } from './poller';
import type { RangeFetcher } from './range-fetcher';
import type { SettingsStore } from './settings-store';
import type { AppTray } from './tray';
import { Updater } from './updater';
import { createWidgetWindow, fitToContent, openExternal } from './window';

export interface ControllerOptions {
  store: SettingsStore;
  data: MarketDataSource;
  usage(): UsageTotals;
  /** Whether OS login-item registration is applied (off when unpackaged). */
  applyLoginItem: boolean;
  /** Test modes: treat the window as focused and ignore real focus/blur and occlusion. */
  assumeFocused: boolean;
  /** `userData/live-cache.json` and `userData/range-cache.json` (null = not persisted). */
  liveCacheFile: string | null;
  rangeCacheFile: string | null;
}

type AddError = Extract<AddSymbolResult, { ok: false }>['error'];

function addError(e: SectionError): AddError {
  if (e === 'duplicate' || e === 'limit' || e === 'no-section') return e;
  return 'invalid';
}

function stringArray(v: unknown): string[] | null {
  return Array.isArray(v) && v.every((x): x is string => typeof x === 'string') ? v : null;
}

/** Owns settings, fetch gate, poller, range history, window and tray; every IPC handler delegates here. */
export class Controller {
  readonly store: SettingsStore;
  readonly live: LiveData;
  private winRef: BrowserWindow | null = null;
  tray: AppTray | null = null;
  quitting = false;
  lastReport: RenderReport | null = null;
  /** Show the window once it has been fitted to its content (avoids a resize flash). */
  showOnFirstFit = false;
  readonly updater: Updater;
  private contentHeight = 0;
  private readonly reportListeners = new Set<(r: RenderReport) => void>();

  constructor(private readonly opts: ControllerOptions) {
    this.store = opts.store;
    this.live = new LiveData({
      data: opts.data,
      getSettings: () => this.store.get(),
      onChange: () => this.broadcast(),
      focused: opts.assumeFocused,
      liveCacheFile: opts.liveCacheFile,
      rangeCacheFile: opts.rangeCacheFile,
    });
    this.updater = new Updater(() => this.broadcast());
  }

  get poller(): Poller {
    return this.live.poller;
  }

  get ranges(): RangeFetcher {
    return this.live.ranges;
  }

  /** The widget window, or null once it is closed/destroyed (never a dead object). */
  get win(): BrowserWindow | null {
    const w = this.winRef;
    if (!w || w.isDestroyed() || w.webContents.isDestroyed()) return null;
    return w;
  }

  createWindow(): BrowserWindow {
    const win = createWidgetWindow({
      settings: this.store.get(),
      shouldHideOnClose: () => !this.quitting,
      onMoved: (pos: WindowPosition) => this.store.update({ bounds: pos }),
    });
    const visibility = () => {
      this.tray?.refresh();
      if (!win.isDestroyed()) this.applyGate({ hidden: !win.isVisible() || win.isMinimized() });
    };
    win.on('show', visibility);
    win.on('hide', visibility);
    win.on('minimize', visibility);
    win.on('restore', visibility);
    win.on('focus', () => {
      if (!this.opts.assumeFocused) this.applyGate({ focused: true });
    });
    win.on('blur', () => {
      if (!this.opts.assumeFocused) this.applyGate({ focused: false });
    });
    win.on('closed', () => {
      if (this.winRef === win) this.winRef = null;
    });
    this.winRef = win;
    return win;
  }

  /** Start live polling and the offline badge tick; nothing is fetched until the gate opens. */
  start(): void {
    this.live.start();
  }

  // -- fetch gate -------------------------------------------------------------

  /** Apply a fetch-gate change (window focus/visibility, background setting). */
  applyGate(patch: Partial<GateInputs>): void {
    this.live.applyGate(patch);
  }

  /** Renderer: `document.visibilityState` (Chromium occlusion tracking; best effort). */
  reportVisibility(visible: unknown): void {
    if (typeof visible !== 'boolean' || this.opts.assumeFocused) return;
    this.applyGate({ occluded: !visible });
  }

  /** Resume from sleep: fetch only if the window is focused. */
  onResume(): void {
    this.live.onResume();
  }

  setBackgroundUpdates(on: unknown): void {
    if (typeof on !== 'boolean') return;
    this.store.update({ backgroundUpdates: on });
    this.applyGate({ backgroundUpdates: on });
    this.broadcast();
  }

  ensureRanges(): Promise<void> {
    return this.live.ensureRanges();
  }

  // -- state ------------------------------------------------------------------

  state(): AppState {
    return {
      version: app.getVersion(),
      settings: this.store.get(),
      sections: this.live.sectionViews(),
      live: this.live.info(),
      usage: this.opts.usage(),
      update: this.updater.state,
    };
  }

  broadcast(): void {
    this.win?.webContents.send(IPC.stateUpdate, this.state());
    this.tray?.refresh();
  }

  // -- sections ---------------------------------------------------------------

  private apply(op: (s: Settings) => OpResult): SectionError | null {
    const r = op(this.store.get());
    if (!r.ok) return r.error;
    this.store.update({ sections: r.settings.sections });
    void this.ensureRanges();
    this.broadcast();
    return null;
  }

  /** New empty section at the top; returns its id (null at the 20-section limit). */
  createSection(): string | null {
    const id = randomId();
    return this.apply((s) => ops.createSection(s, id)) === null ? id : null;
  }

  renameSection(id: unknown, name: unknown): SectionError | null {
    if (!isSectionId(id) || typeof name !== 'string') return 'invalid';
    return this.apply((s) => ops.renameSection(s, id, name));
  }

  deleteSection(id: unknown): SectionError | null {
    if (!isSectionId(id)) return 'invalid';
    return this.apply((s) => ops.deleteSection(s, id));
  }

  setSectionRange(id: unknown, range: unknown): SectionError | null {
    if (!isSectionId(id) || !isRangeKey(range)) return 'invalid';
    return this.apply((s) => ops.setSectionRange(s, id, range));
  }

  setSectionCollapsed(id: unknown, collapsed: unknown): SectionError | null {
    if (!isSectionId(id) || typeof collapsed !== 'boolean') return 'invalid';
    return this.apply((s) => ops.setSectionCollapsed(s, id, collapsed));
  }

  reorderSections(ids: unknown): SectionError | null {
    const list = stringArray(ids);
    if (!list) return 'invalid';
    return this.apply((s) => ops.reorderSections(s, list));
  }

  /**
   * Validate and add at the top of a section. A symbol already shown in
   * another section needs no request; otherwise it is validated by fetching
   * its live quote (only while the fetch gate is open).
   */
  async addSymbol(sectionId: unknown, input: unknown): Promise<AddSymbolResult> {
    const symbol = normalizeSymbol(input);
    if (!symbol) return { ok: false, symbol: null, error: 'invalid' };
    if (!isSectionId(sectionId)) return { ok: false, symbol, error: 'no-section' };
    const pre = ops.canAddSymbol(this.store.get(), sectionId, symbol);
    if (pre) return { ok: false, symbol, error: addError(pre) };
    let quote: Quote | undefined = this.poller.quote(symbol);
    if (!quote) {
      if (!this.live.gate.open) return { ok: false, symbol, error: 'network' };
      try {
        quote = await this.opts.data.fetchQuote(symbol);
      } catch (e) {
        return { ok: false, symbol, error: classifyError(e) === 'not-found' ? 'not-found' : 'network' };
      }
    }
    // Re-check: settings may have changed while we were fetching.
    const r = ops.addSymbol(this.store.get(), sectionId, symbol);
    if (!r.ok) return { ok: false, symbol, error: addError(r.error) };
    this.store.update({ sections: r.settings.sections });
    this.poller.setQuote(symbol, quote);
    void this.ensureRanges();
    this.broadcast();
    return { ok: true, symbol };
  }

  removeSymbol(sectionId: unknown, symbol: unknown): SectionError | null {
    const sym = normalizeSymbol(symbol);
    if (!isSectionId(sectionId) || !sym) return 'invalid';
    return this.apply((s) => ops.removeSymbol(s, sectionId, sym));
  }

  moveSymbol(fromId: unknown, toId: unknown, symbol: unknown, toIndex: unknown): SectionError | null {
    const sym = normalizeSymbol(symbol);
    if (!isSectionId(fromId) || !isSectionId(toId) || !sym) return 'invalid';
    if (typeof toIndex !== 'number' || !Number.isFinite(toIndex)) return 'invalid';
    return this.apply((s) => ops.moveSymbol(s, fromId, toId, sym, toIndex));
  }

  reorderSymbols(sectionId: unknown, symbols: unknown): SectionError | null {
    const list = stringArray(symbols);
    if (!isSectionId(sectionId) || !list) return 'invalid';
    return this.apply((s) => ops.reorderSymbols(s, sectionId, list));
  }

  // -- settings ---------------------------------------------------------------

  setCompact(on: unknown): void {
    if (typeof on !== 'boolean') return;
    this.store.update({ compact: on });
    const win = this.win;
    if (win) fitToContent(win, on, this.contentHeight);
    this.broadcast();
  }

  setOpacity(value: unknown): void {
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    const opacity = clampOpacity(value);
    this.store.update({ opacity });
    this.win?.setOpacity(opacity);
    this.broadcast();
  }

  setLaunchAtLogin(on: unknown): void {
    if (typeof on !== 'boolean') return;
    this.store.update({ launchAtLogin: on });
    this.applyLoginItem();
    this.broadcast();
  }

  applyLoginItem(): void {
    if (this.opts.applyLoginItem) app.setLoginItemSettings({ openAtLogin: this.store.get().launchAtLogin });
  }

  checkForUpdates(): Promise<UpdateState> {
    return this.updater.check();
  }

  openUpdatePage(): void {
    const u = this.updater.state;
    if (u.kind === 'available' && isReleasePageUrl(u.url)) openExternal(u.url);
  }

  // -- window -----------------------------------------------------------------

  resizeToContent(height: unknown): void {
    const win = this.win;
    if (typeof height !== 'number' || !Number.isFinite(height) || !win) return;
    this.contentHeight = height;
    fitToContent(win, this.store.get().compact, height);
    if (this.showOnFirstFit) {
      this.showOnFirstFit = false;
      this.showWindow();
    }
  }

  reportRendered(report: unknown): void {
    if (typeof report !== 'object' || report === null) return;
    const r = report as Partial<RenderReport>;
    if (typeof r.rows !== 'number' || !Array.isArray(r.sections)) return;
    this.lastReport = { rows: r.rows, sections: r.sections };
    for (const l of this.reportListeners) l(this.lastReport);
  }

  onReport(listener: (r: RenderReport) => void): () => void {
    this.reportListeners.add(listener);
    return () => this.reportListeners.delete(listener);
  }

  showWindow(): void {
    const win = this.win;
    if (!win) return;
    win.show();
    win.focus();
  }

  hideWindow(): void {
    this.win?.hide();
  }

  toggleWindow(): void {
    if (this.win?.isVisible()) this.hideWindow();
    else this.showWindow();
  }

  quit(): void {
    this.quitting = true;
    app.quit();
  }

  shutdown(): void {
    this.quitting = true;
    this.live.stop();
    this.updater.stop();
    try {
      this.store.flush();
    } catch (e) {
      console.error('Failed to save settings on quit:', e);
    }
    this.live.saveOnQuit();
  }
}
