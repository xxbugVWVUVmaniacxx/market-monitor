import { app } from 'electron';
import type { BrowserWindow } from 'electron';
import { classifyError } from '../shared/errors';
import { IPC } from '../shared/ipc';
import { isPermutation } from '../shared/list';
import { clampOpacity } from '../shared/settings';
import { normalizeSymbol } from '../shared/symbols';
import type { AddSymbolResult, AppState, Quote, RenderReport, UpdateState, WindowPosition } from '../shared/types';
import { Poller } from './poller';
import type { SettingsStore } from './settings-store';
import type { AppTray } from './tray';
import { checkForUpdates } from './updater';
import { createWidgetWindow, fitToContent, openExternal } from './window';

export interface ControllerOptions {
  store: SettingsStore;
  fetchQuote(symbol: string): Promise<Quote>;
  /** Whether OS login-item registration is applied (off when unpackaged). */
  applyLoginItem: boolean;
}

/** Owns settings, poller, window and tray; every IPC handler delegates here. */
export class Controller {
  readonly store: SettingsStore;
  readonly poller: Poller;
  win: BrowserWindow | null = null;
  tray: AppTray | null = null;
  quitting = false;
  lastReport: RenderReport | null = null;
  /** Show the window once it has been fitted to its content (avoids a resize flash). */
  showOnFirstFit = false;
  private update: UpdateState = { kind: 'idle' };
  private contentHeight = 0;
  private readonly reportListeners = new Set<(r: RenderReport) => void>();

  constructor(private readonly opts: ControllerOptions) {
    this.store = opts.store;
    this.poller = new Poller({
      fetchQuote: (s) => opts.fetchQuote(s),
      getSymbols: () => this.store.get().symbols,
      onUpdate: () => this.broadcast(),
    });
  }

  createWindow(): BrowserWindow {
    this.win = createWidgetWindow({
      settings: this.store.get(),
      shouldHideOnClose: () => !this.quitting,
      onMoved: (pos: WindowPosition) => this.store.update({ bounds: pos }),
    });
    this.win.on('show', () => this.tray?.refresh());
    this.win.on('hide', () => this.tray?.refresh());
    return this.win;
  }

  state(): AppState {
    return {
      version: app.getVersion(),
      settings: this.store.get(),
      poll: this.poller.snapshot(),
      update: this.update,
    };
  }

  broadcast(): void {
    const win = this.win;
    if (win && !win.isDestroyed()) win.webContents.send(IPC.stateUpdate, this.state());
    this.tray?.refresh();
  }

  async addSymbol(input: unknown): Promise<AddSymbolResult> {
    const symbol = normalizeSymbol(input);
    if (!symbol) return { ok: false, symbol: null, error: 'invalid' };
    if (this.store.get().symbols.includes(symbol)) return { ok: false, symbol, error: 'duplicate' };
    let quote: Quote;
    try {
      quote = await this.opts.fetchQuote(symbol);
    } catch (e) {
      const kind = classifyError(e);
      return { ok: false, symbol, error: kind === 'not-found' ? 'not-found' : 'network' };
    }
    // Re-check: another add may have completed while we were fetching.
    const symbols = this.store.get().symbols;
    if (symbols.includes(symbol)) return { ok: false, symbol, error: 'duplicate' };
    this.store.update({ symbols: [...symbols, symbol] });
    this.poller.setQuote(symbol, quote);
    this.broadcast();
    void this.poller.pollNow();
    return { ok: true, symbol };
  }

  removeSymbol(input: unknown): void {
    const symbol = normalizeSymbol(input);
    if (!symbol) return;
    const symbols = this.store.get().symbols;
    if (!symbols.includes(symbol)) return;
    this.store.update({ symbols: symbols.filter((s) => s !== symbol) });
    this.broadcast();
  }

  reorder(input: unknown): void {
    if (!Array.isArray(input)) return;
    const next: unknown[] = input;
    if (!next.every((s): s is string => typeof s === 'string')) return;
    if (!isPermutation(this.store.get().symbols, next)) return;
    this.store.update({ symbols: next });
    this.broadcast();
  }

  setCompact(on: unknown): void {
    if (typeof on !== 'boolean') return;
    this.store.update({ compact: on });
    if (this.win) fitToContent(this.win, on, this.contentHeight);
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

  async checkForUpdates(): Promise<UpdateState> {
    this.update = { kind: 'checking' };
    this.broadcast();
    this.update = await checkForUpdates();
    this.broadcast();
    return this.update;
  }

  openUpdatePage(): void {
    if (this.update.kind === 'available' && this.update.url) openExternal(this.update.url);
  }

  resizeToContent(height: unknown): void {
    if (typeof height !== 'number' || !Number.isFinite(height) || !this.win) return;
    this.contentHeight = height;
    fitToContent(this.win, this.store.get().compact, height);
    if (this.showOnFirstFit) {
      this.showOnFirstFit = false;
      this.showWindow();
    }
  }

  reportRendered(report: unknown): void {
    if (typeof report !== 'object' || report === null) return;
    const r = report as Partial<RenderReport>;
    if (typeof r.rows !== 'number' || typeof r.prices !== 'object' || r.prices === null) return;
    this.lastReport = { rows: r.rows, prices: { ...r.prices } };
    for (const l of this.reportListeners) l(this.lastReport);
  }

  onReport(listener: (r: RenderReport) => void): () => void {
    this.reportListeners.add(listener);
    return () => this.reportListeners.delete(listener);
  }

  showWindow(): void {
    const win = this.win;
    if (!win || win.isDestroyed()) return;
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
    this.poller.stop();
    try {
      this.store.flush();
    } catch (e) {
      console.error('Failed to save settings on quit:', e);
    }
  }
}
