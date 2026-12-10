/**
 * The last live snapshot, persisted to `userData/live-cache.json` so the
 * widget can render real (and honestly aged) data on startup without
 * fetching before it is focused. Pure validation; never throws.
 */
import { normalizeSymbol } from './symbols';
import type { Quote, Range, SparkPoint, TradingPeriod } from './types';

export interface LiveSnapshot {
  quotes: Record<string, Quote>;
  /** Trading period of the quote that drives the market badge. */
  tradingPeriod: TradingPeriod | null;
  /** Epoch ms of the last successful live poll. */
  updatedAt: number | null;
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const numOrNull = (v: unknown): number | null | undefined => (v === null ? null : (num(v) ?? undefined));
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function range(v: unknown): Range | null {
  if (!isObj(v)) return null;
  const start = num(v.start);
  const end = num(v.end);
  return start !== null && end !== null ? { start, end } : null;
}

export function validateTradingPeriod(v: unknown): TradingPeriod | null {
  if (!isObj(v)) return null;
  const pre = range(v.pre);
  const regular = range(v.regular);
  const post = range(v.post);
  return pre && regular && post ? { pre, regular, post } : null;
}

function points(v: unknown): SparkPoint[] | null {
  if (!Array.isArray(v)) return null;
  const out: SparkPoint[] = [];
  for (const p of v) {
    if (!isObj(p)) return null;
    const t = num(p.t);
    const c = num(p.c);
    if (t === null || c === null) return null;
    out.push({ t, c });
  }
  return out;
}

/** A structurally valid Quote, or null. */
export function validateQuote(v: unknown): Quote | null {
  if (!isObj(v)) return null;
  const symbol = normalizeSymbol(v.symbol);
  const name = str(v.name);
  const currency = str(v.currency);
  const price = num(v.price);
  const previousClose = num(v.previousClose);
  const change = num(v.change);
  const changePct = num(v.changePct);
  const marketTime = num(v.marketTime);
  const dayHigh = numOrNull(v.dayHigh);
  const dayLow = numOrNull(v.dayLow);
  const volume = numOrNull(v.volume);
  const sparkline = points(v.sparkline);
  if (!symbol || name === null || currency === null || price === null || previousClose === null) return null;
  if (change === null || changePct === null || marketTime === null || sparkline === null) return null;
  if (dayHigh === undefined || dayLow === undefined || volume === undefined) return null;
  const tz = v.exchangeTimezone === null ? null : str(v.exchangeTimezone);
  if (tz === null && v.exchangeTimezone !== null) return null;
  return {
    symbol,
    name,
    currency,
    price,
    previousClose,
    change,
    changePct,
    dayHigh,
    dayLow,
    volume,
    marketTime,
    sparkline,
    tradingPeriod: v.tradingPeriod === null ? null : validateTradingPeriod(v.tradingPeriod),
    exchangeTimezone: tz,
  };
}

/** Parse `live-cache.json` content; anything unexpected yields null (the file is discarded). */
export function validateLiveSnapshot(json: unknown): LiveSnapshot | null {
  if (!isObj(json) || json.version !== 1 || !isObj(json.quotes)) return null;
  const quotes: Record<string, Quote> = {};
  for (const [key, value] of Object.entries(json.quotes)) {
    const q = validateQuote(value);
    if (q && normalizeSymbol(key) === key) quotes[key] = q;
  }
  const updatedAt = json.updatedAt === null ? null : num(json.updatedAt);
  if (updatedAt === null && json.updatedAt !== null) return null;
  return { quotes, tradingPeriod: validateTradingPeriod(json.tradingPeriod), updatedAt };
}

export function serializeLiveSnapshot(s: LiveSnapshot): Obj {
  return { version: 1, ...s };
}
