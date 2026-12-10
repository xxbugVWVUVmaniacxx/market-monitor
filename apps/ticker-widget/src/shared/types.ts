import type { RangeKey } from './ranges';

export type { RangeKey };

/** Epoch-seconds range, as returned by Yahoo's `currentTradingPeriod`. */
export interface Range {
  start: number;
  end: number;
}

export interface TradingPeriod {
  pre: Range;
  regular: Range;
  post: Range;
}

export interface SparkPoint {
  /** Epoch ms. */
  t: number;
  /** Close price. */
  c: number;
}

export interface Quote {
  symbol: string;
  /** shortName ?? symbol */
  name: string;
  currency: string;
  price: number;
  /** previousClose ?? chartPreviousClose */
  previousClose: number;
  /** price - previousClose */
  change: number;
  /** change / previousClose * 100 */
  changePct: number;
  dayHigh: number | null;
  dayLow: number | null;
  volume: number | null;
  /** Epoch ms. */
  marketTime: number;
  /** Intraday closes with nulls dropped. */
  sparkline: SparkPoint[];
  tradingPeriod: TradingPeriod | null;
  /** IANA timezone of the listing exchange (used to find a US-listed quote). */
  exchangeTimezone: string | null;
}

export type MarketStatus = 'pre' | 'open' | 'after' | 'closed';

export type FetchErrorKind = 'not-found' | 'rate-limit' | 'network' | 'data';

export interface PollError {
  symbol: string;
  kind: FetchErrorKind;
  message: string;
}

/** Pushed from the main-process poller to the renderer. */
export interface PollSnapshot {
  /** Last good quote per symbol (keyed by the watchlist symbol). */
  quotes: Record<string, Quote>;
  status: MarketStatus;
  /** Epoch ms of the last successful poll, or null if none yet. */
  updatedAt: number | null;
  errors: PollError[];
}

export interface WindowPosition {
  x: number;
  y: number;
}

/** A named, collapsible group of tickers compared on one time range. */
export interface Section {
  /** Stable random id (crypto.randomUUID). */
  id: string;
  /** 1–30 characters after trim. */
  name: string;
  range: RangeKey;
  collapsed: boolean;
  /** Ordered, unique within the section. */
  symbols: string[];
}

export interface Settings {
  version: 2;
  /** Ordered top to bottom. */
  sections: Section[];
  compact: boolean;
  /** 0.4–1.0 */
  opacity: number;
  launchAtLogin: boolean;
  /** Keep polling (slowly) while the window is visible but not focused. */
  backgroundUpdates: boolean;
  bounds: WindowPosition | null;
}

/** A cached history series for one (symbol, range) pair, range != 1D. */
export interface RangeSeries {
  /** `meta.chartPreviousClose`: the close just before the range starts. */
  baseline: number;
  /** Closes with nulls dropped, downsampled to at most 120 points. */
  points: SparkPoint[];
  /** Min of the bars' `low[]` / max of `high[]` over the full response (before downsampling). */
  low: number | null;
  high: number | null;
}

/** One row as the renderer draws it: everything already computed for the section's range. */
export interface RowData {
  symbol: string;
  name: string;
  currency: string;
  /** Live price from the 1D poll, or null while nothing is known yet. */
  price: number | null;
  range: RangeKey;
  /** Sparkline points (live tail applied), at most 120. */
  series: SparkPoint[];
  /** Baseline of the range (dotted line); null while the range series is loading. */
  baseline: number | null;
  change: number | null;
  changePct: number | null;
  low: number | null;
  high: number | null;
  /** Today's volume (from the 1D quote), whatever the range. */
  volume: number | null;
  /** False when the value (today's volume) does not pertain to the row's range. */
  volumePertains: boolean;
}

export interface SectionView {
  id: string;
  name: string;
  range: RangeKey;
  collapsed: boolean;
  rows: RowData[];
}

/** What the fetch gate currently allows (brief 02 §3). */
export type GateMode = 'foreground' | 'background' | 'paused';

export interface LiveInfo {
  status: MarketStatus;
  /** Epoch ms of the last successful live poll (possibly restored from disk), or null. */
  updatedAt: number | null;
  /** The last live cycle hit HTTP 429 or a network error. */
  retrying: boolean;
  mode: GateMode;
  /** Poll interval while in background mode (for the footer), else null. */
  backgroundEveryMs: number | null;
}

export interface UsageTotals {
  live: number;
  range: number;
  /** Some responses had no Content-Length, so their decoded size was counted. */
  approximate: boolean;
}

export type UpdateState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'unsupported'; message: string }
  | { kind: 'up-to-date'; message: string }
  | { kind: 'available'; message: string; url: string | null }
  | { kind: 'ready'; message: string }
  | { kind: 'error'; message: string };

/** Everything the renderer needs to draw itself. */
export interface AppState {
  version: string;
  settings: Settings;
  sections: SectionView[];
  live: LiveInfo;
  usage: UsageTotals;
  update: UpdateState;
}

export type AddSymbolResult =
  | { ok: true; symbol: string }
  | { ok: false; symbol: string | null; error: 'invalid' | 'duplicate' | 'not-found' | 'network' | 'limit' | 'no-section' };

/** One rendered section, as reported back by the renderer (smoke/UI checks). */
export interface RenderedSection {
  id: string;
  name: string;
  range: RangeKey;
  collapsed: boolean;
  symbols: string[];
  /** Displayed price per symbol, parsed back to a number (NaN if not numeric). */
  prices: Record<string, number>;
  /** Displayed percent text per symbol (e.g. `+1.23 %`). */
  pcts: Record<string, string>;
  /** Displayed range tag per symbol (e.g. `· 5D`). */
  tags: Record<string, string>;
}

/** What the renderer reports after drawing (used by smoke/screenshot modes). */
export interface RenderReport {
  rows: number;
  sections: RenderedSection[];
}
