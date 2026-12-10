import { describe, expect, it } from 'vitest';
import type { FetchLike } from '../src/main/yahoo-client';
import { fetchQuote, fetchRangeSeries } from '../src/main/yahoo-client';
import { DataError, NetworkError, RateLimitError, SymbolNotFoundError } from '../src/shared/errors';
import { loadFixture } from './helpers';

function respond(status: number, body: unknown, headers: Record<string, string> = {}): FetchLike {
  return () =>
    Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }));
}

describe('fetchQuote (no network; fake fetch)', () => {
  it('requests the chart URL with the URL-encoded symbol and user agent', async () => {
    let seenUrl = '';
    let seenUa = '';
    let seenEncoding = '';
    const f: FetchLike = (url, init) => {
      seenUrl = url;
      seenUa = new Headers(init.headers).get('User-Agent') ?? '';
      seenEncoding = new Headers(init.headers).get('Accept-Encoding') ?? '';
      return respond(200, loadFixture('GSPC.json'))(url, init);
    };
    const q = await fetchQuote('^GSPC', f);
    expect(q.symbol).toBe('^GSPC');
    expect(seenUrl).toBe(
      'https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=1d&interval=5m&includePrePost=false',
    );
    expect(seenUa).toBe('Mozilla/5.0 (compatible; market-monitor/0.1)');
    expect(seenEncoding).toBe('gzip');
  });

  it('fetches range series with the coarse interval for the range', async () => {
    let seenUrl = '';
    const f: FetchLike = (url, init) => {
      seenUrl = url;
      return respond(200, loadFixture('AAPL-6M.json'))(url, init);
    };
    const s = await fetchRangeSeries('AAPL', '6M', f);
    expect(seenUrl).toBe('https://query1.finance.yahoo.com/v8/finance/chart/AAPL?range=6mo&interval=1wk&includePrePost=false');
    expect(s.baseline).toBe(290.55);
  });

  it('reports bytes: Content-Length when present, else the decoded size (approximate)', async () => {
    const body = JSON.stringify(loadFixture('AAPL-1M.json'));
    const seen: [number, boolean][] = [];
    await fetchRangeSeries('AAPL', '1M', respond(200, body, { 'content-length': '1276' }), (b, exact) => seen.push([b, exact]));
    await fetchQuote('AAPL', respond(200, loadFixture('AAPL.json')), (b, exact) => seen.push([b, exact]));
    expect(seen[0]).toEqual([1276, true]);
    expect(seen[1][1]).toBe(false);
    expect(seen[1][0]).toBe(Buffer.byteLength(JSON.stringify(loadFixture('AAPL.json'))));
  });

  it('counts bytes of error responses too', async () => {
    const seen: number[] = [];
    await expect(fetchQuote('AAPL', respond(429, 'Too Many Requests'), (b) => seen.push(b))).rejects.toBeInstanceOf(RateLimitError);
    expect(seen).toEqual([17]);
  });

  it('encodes = in FX symbols', async () => {
    let seenUrl = '';
    const f: FetchLike = (url, init) => {
      seenUrl = url;
      return respond(200, loadFixture('AAPL.json'))(url, init);
    };
    await fetchQuote('EURUSD=X', f);
    expect(seenUrl).toContain('/chart/EURUSD%3DX?');
  });

  it('maps 404 + chart.error to SymbolNotFoundError', async () => {
    await expect(fetchQuote('ZZZZNOTREAL', respond(404, loadFixture('ZZZZNOTREAL.json')))).rejects.toBeInstanceOf(
      SymbolNotFoundError,
    );
  });

  it('maps 429 to RateLimitError', async () => {
    await expect(fetchQuote('AAPL', respond(429, 'Too Many Requests'))).rejects.toBeInstanceOf(RateLimitError);
  });

  it('maps 5xx and thrown fetch errors to NetworkError', async () => {
    await expect(fetchQuote('AAPL', respond(503, 'down'))).rejects.toBeInstanceOf(NetworkError);
    await expect(fetchQuote('AAPL', () => Promise.reject(new TypeError('fetch failed')))).rejects.toBeInstanceOf(
      NetworkError,
    );
  });

  it('maps a non-JSON 200 body to DataError', async () => {
    await expect(fetchQuote('AAPL', respond(200, '<html>'))).rejects.toBeInstanceOf(DataError);
  });
});
