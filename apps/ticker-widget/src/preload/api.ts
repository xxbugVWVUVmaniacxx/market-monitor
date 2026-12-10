import type { SectionError } from '../shared/sections';
import type { AddSymbolResult, AppState, RangeKey, RenderReport, UpdateState } from '../shared/types';

/** The minimal API the preload exposes to the renderer as `window.ticker`. */
export interface TickerApi {
  getState(): Promise<AppState>;
  /** New empty section at the top; resolves to its id (null at the section limit). */
  createSection(): Promise<string | null>;
  renameSection(id: string, name: string): Promise<SectionError | null>;
  deleteSection(id: string): Promise<SectionError | null>;
  setSectionRange(id: string, range: RangeKey): Promise<SectionError | null>;
  setSectionCollapsed(id: string, collapsed: boolean): Promise<SectionError | null>;
  reorderSections(ids: string[]): Promise<SectionError | null>;
  addSymbol(sectionId: string, input: string): Promise<AddSymbolResult>;
  removeSymbol(sectionId: string, symbol: string): Promise<SectionError | null>;
  moveSymbol(fromSectionId: string, toSectionId: string, symbol: string, toIndex: number): Promise<SectionError | null>;
  reorderSymbols(sectionId: string, symbols: string[]): Promise<SectionError | null>;
  setCompact(on: boolean): Promise<void>;
  setOpacity(value: number): Promise<void>;
  setLaunchAtLogin(on: boolean): Promise<void>;
  setBackgroundUpdates(on: boolean): Promise<void>;
  checkForUpdates(): Promise<UpdateState>;
  openUpdatePage(): void;
  resizeToContent(height: number): void;
  /** `document.visibilityState === 'visible'` (window not fully covered). */
  reportVisibility(visible: boolean): void;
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
