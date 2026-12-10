import { DataError, SymbolNotFoundError } from './errors';
import { downsample } from './downsample';
import type { Quote, Range, RangeSeries, SparkPoint, TradingPeriod } from './types';

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

function parseRange(v: unknown): Range | null {
  if (!isObj(v)) return null;
  const start = num(v.start);
  const end = num(v.end);
  return start !== null && end !== null ? { start, end } : null;
}

function parseTradingPeriod(v: unknown): TradingPeriod | null {
  if (!isObj(v)) return null;
  const pre = parseRange(v.pre);
  const regular = parseRange(v.regular);
  const post = parseRange(v.post);
  return pre && regular && post ? { pre, regular, post } : null;
}

function parseSparkline(result: Obj): SparkPoint[] {
  const timestamps = result.timestamp;
  const indicators = result.indicators;
  if (!Array.isArray(timestamps) || !isObj(indicators) || !Array.isArray(indicators.quote)) return [];
  const q0: unknown = indicators.quote[0];
  if (!isObj(q0) || !Array.isArray(q0.close)) return [];
  const closes = q0.close as unknown[];
  const points: SparkPoint[] = [];
  const n = Math.min(timestamps.length, closes.length);
  for (let i = 0; i < n; i++) {
    const t = num(timestamps[i]);
    const c = num(closes[i]);
    if (t !== null && c !== null) points.push({ t: t * 1000, c });
  }
  return points;
}

/** The first chart result with its meta, or a typed error (shared by both parsers). */
function chartResult(json: unknown, requestedSymbol: string): { result: Obj; meta: Obj } {
  if (!isObj(json) || !isObj(json.chart)) throw new DataError('Malformed response: missing chart');
  const chart = json.chart;
  if (chart.error !== null && chart.error !== undefined) {
    const err = chart.error;
    const detail = isObj(err) ? (str(err.description) ?? str(err.code) ?? undefined) : undefined;
    throw new SymbolNotFoundError(requestedSymbol, detail);
  }
  if (!Array.isArray(chart.result) || chart.result.length === 0) {
    throw new SymbolNotFoundError(requestedSymbol, 'empty result');
  }
  const result: unknown = chart.result[0];
  if (!isObj(result) || !isObj(result.meta)) throw new DataError('Malformed response: missing meta');
  return { result, meta: result.meta };
}

/**
 * Normalize a raw Yahoo chart response into a Quote.
 *
 * @throws SymbolNotFoundError when `chart.error` is set or `result` is empty.
 * @throws DataError when the response is malformed or has no usable price.
 */
export function parseChartResponse(json: unknown, requestedSymbol = 'unknown'): Quote {
  const { result, meta } = chartResult(json, requestedSymbol);

  const symbol = str(meta.symbol) ?? requestedSymbol;
  const price = num(meta.regularMarketPrice);
  if (price === null) throw new DataError(`No price for ${symbol}`);
  const previousClose = num(meta.previousClose) ?? num(meta.chartPreviousClose);
  if (previousClose === null) throw new DataError(`No previous close for ${symbol}`);

  const change = price - previousClose;
  const changePct = previousClose === 0 ? 0 : (change / previousClose) * 100;
  const marketTimeS = num(meta.regularMarketTime);

  return {
    symbol,
    name: str(meta.shortName) ?? symbol,
    currency: str(meta.currency) ?? 'USD',
    price,
    previousClose,
    change,
    changePct,
    dayHigh: num(meta.regularMarketDayHigh),
    dayLow: num(meta.regularMarketDayLow),
    volume: num(meta.regularMarketVolume),
    marketTime: marketTimeS !== null ? marketTimeS * 1000 : 0,
    sparkline: parseSparkline(result),
    tradingPeriod: parseTradingPeriod(meta.currentTradingPeriod),
    exchangeTimezone: str(meta.exchangeTimezoneName),
  };
}

/** Min of `indicators.quote[0][key]` (`low`) or max (`high`), nulls skipped. */
function barExtreme(result: Obj, key: 'low' | 'high'): number | null {
  const indicators = result.indicators;
  if (!isObj(indicators) || !Array.isArray(indicators.quote)) return null;
  const q0: unknown = indicators.quote[0];
  if (!isObj(q0) || !Array.isArray(q0[key])) return null;
  let out: number | null = null;
  for (const v of q0[key] as unknown[]) {
    const n = num(v);
    if (n === null) continue;
    if (out === null || (key === 'low' ? n < out : n > out)) out = n;
  }
  return out;
}

/**
 * Normalize a range-history response (5D/1M/6M/1Y): baseline is
 * `meta.chartPreviousClose` (the close before the range starts; never
 * `previousClose`, which 6M/1Y responses lack), closes are downsampled to at
 * most 120 points, low/high come from the bars' lows/highs (full response).
 *
 * @throws SymbolNotFoundError, or DataError when there is no baseline.
 */
export function parseRangeSeries(json: unknown, requestedSymbol = 'unknown'): RangeSeries {
  const { result, meta } = chartResult(json, requestedSymbol);
  const baseline = num(meta.chartPreviousClose);
  if (baseline === null) throw new DataError(`No chartPreviousClose for ${str(meta.symbol) ?? requestedSymbol}`);
  const points = parseSparkline(result);
  let low = barExtreme(result, 'low');
  let high = barExtreme(result, 'high');
  // Closes are included too, so the range still exists if a response lacks lows/highs.
  for (const p of points) {
    low = low === null ? p.c : Math.min(low, p.c);
    high = high === null ? p.c : Math.max(high, p.c);
  }
  return { baseline, points: downsample(points), low, high };
}
