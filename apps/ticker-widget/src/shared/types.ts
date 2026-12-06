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

export interface Settings {
  version: 1;
  /** Ordered watchlist. */
  symbols: string[];
  compact: boolean;
  /** 0.4–1.0 */
  opacity: number;
  launchAtLogin: boolean;
  bounds: WindowPosition | null;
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
  poll: PollSnapshot;
  update: UpdateState;
}

export type AddSymbolResult =
  | { ok: true; symbol: string }
  | { ok: false; symbol: string | null; error: 'invalid' | 'duplicate' | 'not-found' | 'network' };

/** What the renderer reports after drawing (used by smoke/screenshot modes). */
export interface RenderReport {
  rows: number;
  /** Displayed price per symbol, parsed back to a number (NaN if not numeric). */
  prices: Record<string, number>;
}
