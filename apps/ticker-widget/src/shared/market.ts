import type { MarketStatus, Quote, Range, TradingPeriod } from './types';

export const US_MARKET_TIMEZONE = 'America/New_York';
export const FALLBACK_STATUS_SYMBOL = 'SPY';

const OPEN_INTERVAL_MS = 15_000;
const IDLE_INTERVAL_MS = 5 * 60_000;
const BACKOFF_BASE_MS = 15_000;
const BACKOFF_MAX_MS = 5 * 60_000;

function inRange(nowS: number, r: Range): boolean {
  return nowS >= r.start && nowS < r.end;
}

/**
 * US equity market status at `nowMs` given Yahoo's `currentTradingPeriod`.
 * Ranges are half-open [start, end). Outside all three ranges (nights,
 * weekends, holidays) the market is `closed`.
 */
export function marketStatus(nowMs: number, tradingPeriod: TradingPeriod | null): MarketStatus {
  if (!tradingPeriod) return 'closed';
  const nowS = nowMs / 1000;
  if (inRange(nowS, tradingPeriod.regular)) return 'open';
  if (inRange(nowS, tradingPeriod.pre)) return 'pre';
  if (inRange(nowS, tradingPeriod.post)) return 'after';
  return 'closed';
}

/**
 * Delay until the next poll. With no failures: 15 s while open, 5 min
 * otherwise. After `backoffLevel` consecutive failed cycles (429 / network):
 * 15 s, 30 s, 60 s, ... capped at 5 min.
 */
export function pollIntervalMs(status: MarketStatus, backoffLevel: number): number {
  if (backoffLevel <= 0) return status === 'open' ? OPEN_INTERVAL_MS : IDLE_INTERVAL_MS;
  return backoffMs(backoffLevel);
}

/** Retry delay after `level` (>= 1) consecutive failures: 15 s, 30 s, 60 s, ... capped at 5 min. */
export function backoffMs(level: number): number {
  const l = Math.min(Math.max(1, Math.floor(level)), 20);
  return Math.min(BACKOFF_BASE_MS * 2 ** (l - 1), BACKOFF_MAX_MS);
}

export function isUsListed(quote: Quote): boolean {
  return quote.exchangeTimezone === US_MARKET_TIMEZONE && quote.tradingPeriod !== null;
}

/** First US-listed quote in watchlist order, or null. */
export function pickStatusQuote(symbols: readonly string[], quotes: Record<string, Quote>): Quote | null {
  for (const s of symbols) {
    const q = quotes[s];
    if (q && isUsListed(q)) return q;
  }
  return null;
}
