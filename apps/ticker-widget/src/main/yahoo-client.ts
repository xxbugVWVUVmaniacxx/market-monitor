import { DataError, NetworkError, RateLimitError } from '../shared/errors';
import { parseChartResponse, parseRangeSeries } from '../shared/parse';
import { rangeQuery } from '../shared/ranges';
import type { Quote, RangeKey, RangeSeries } from '../shared/types';
import { responseBytes } from '../shared/usage';
import { YAHOO_HEADERS, chartUrl } from '../shared/yahoo';

const TIMEOUT_MS = 10_000;

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** Called once per response with the bytes received (compressed when Content-Length is known). */
export type BytesListener = (bytes: number, exact: boolean) => void;

/** GET a chart URL and return its JSON body, mapping failures to typed errors. */
async function getChartJson(url: string, fetchImpl: FetchLike, onBytes?: BytesListener): Promise<unknown> {
  let res: Response;
  let text: string;
  try {
    res = await fetchImpl(url, { headers: { ...YAHOO_HEADERS }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    text = await res.text();
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  const counted = responseBytes(res.headers.get('content-length'), Buffer.byteLength(text, 'utf8'));
  onBytes?.(counted.bytes, counted.exact);
  if (res.status === 429) throw new RateLimitError();
  // Yahoo answers unknown symbols with 404 + a JSON `chart.error` body.
  if (!res.ok && res.status !== 404) throw new NetworkError(`HTTP ${res.status}`);
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new DataError(`Invalid JSON (HTTP ${res.status})`);
  }
}

/**
 * Fetch and normalize one symbol's live 1D quote (main process only).
 *
 * @throws SymbolNotFoundError, RateLimitError, NetworkError or DataError.
 */
export async function fetchQuote(symbol: string, fetchImpl: FetchLike = fetch, onBytes?: BytesListener): Promise<Quote> {
  return parseChartResponse(await getChartJson(chartUrl(symbol), fetchImpl, onBytes), symbol);
}

/**
 * Fetch one symbol's history series for a non-1D range (coarse interval per
 * `DATA_CONFIG`).
 *
 * @throws SymbolNotFoundError, RateLimitError, NetworkError or DataError.
 */
export async function fetchRangeSeries(
  symbol: string,
  range: RangeKey,
  fetchImpl: FetchLike = fetch,
  onBytes?: BytesListener,
): Promise<RangeSeries> {
  return parseRangeSeries(await getChartJson(chartUrl(symbol, rangeQuery(range)), fetchImpl, onBytes), symbol);
}
