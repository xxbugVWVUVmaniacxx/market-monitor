import type { AddSymbolResult, AppState, RenderReport, UpdateState } from '../shared/types';

/** The minimal API the preload exposes to the renderer as `window.ticker`. */
export interface TickerApi {
  getState(): Promise<AppState>;
  addSymbol(input: string): Promise<AddSymbolResult>;
  removeSymbol(symbol: string): Promise<void>;
  reorder(symbols: string[]): Promise<void>;
  setCompact(on: boolean): Promise<void>;
  setOpacity(value: number): Promise<void>;
  setLaunchAtLogin(on: boolean): Promise<void>;
  checkForUpdates(): Promise<UpdateState>;
  openUpdatePage(): void;
  resizeToContent(height: number): void;
  hide(): void;
  quit(): void;
  reportRendered(report: RenderReport): void;
  /** Subscribe to state pushes; returns an unsubscribe function. */
  onUpdate(callback: (state: AppState) => void): () => void;
}

declare global {
  interface Window {
    ticker: TickerApi;
  }
}
