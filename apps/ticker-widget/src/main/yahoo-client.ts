import { DataError, NetworkError, RateLimitError } from '../shared/errors';
import { parseChartResponse } from '../shared/parse';
import type { Quote } from '../shared/types';
import { YAHOO_USER_AGENT, chartUrl } from '../shared/yahoo';

const TIMEOUT_MS = 10_000;

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/**
 * Fetch and normalize one symbol from Yahoo's chart endpoint (main process only).
 *
 * @throws SymbolNotFoundError, RateLimitError, NetworkError or DataError.
 */
export async function fetchQuote(symbol: string, fetchImpl: FetchLike = fetch): Promise<Quote> {
  let res: Response;
  try {
    res = await fetchImpl(chartUrl(symbol), {
      headers: { 'User-Agent': YAHOO_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new NetworkError(e instanceof Error ? e.message : String(e));
  }
  if (res.status === 429) throw new RateLimitError();
  // Yahoo answers unknown symbols with 404 + a JSON `chart.error` body.
  if (!res.ok && res.status !== 404) throw new NetworkError(`HTTP ${res.status}`);
  let body: unknown;
  try {
    body = await res.json();
  } catch (e) {
    if (e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError')) {
      throw new NetworkError(e.message);
    }
    throw new DataError(`Invalid JSON (HTTP ${res.status})`);
  }
  return parseChartResponse(body, symbol);
}
