import { DataError, SymbolNotFoundError } from './errors';
import type { Quote, Range, SparkPoint, TradingPeriod } from './types';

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

/**
 * Normalize a raw Yahoo chart response into a Quote.
 *
 * @throws SymbolNotFoundError when `chart.error` is set or `result` is empty.
 * @throws DataError when the response is malformed or has no usable price.
 */
export function parseChartResponse(json: unknown, requestedSymbol = 'unknown'): Quote {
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
  const meta = result.meta;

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
