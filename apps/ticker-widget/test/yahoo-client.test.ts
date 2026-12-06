import { describe, expect, it } from 'vitest';
import type { FetchLike } from '../src/main/yahoo-client';
import { fetchQuote } from '../src/main/yahoo-client';
import { DataError, NetworkError, RateLimitError, SymbolNotFoundError } from '../src/shared/errors';
import { loadFixture } from './helpers';

function respond(status: number, body: unknown): FetchLike {
  return () =>
    Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
}

describe('fetchQuote (no network; fake fetch)', () => {
  it('requests the chart URL with the URL-encoded symbol and user agent', async () => {
    let seenUrl = '';
    let seenUa = '';
    const f: FetchLike = (url, init) => {
      seenUrl = url;
      seenUa = new Headers(init.headers).get('User-Agent') ?? '';
      return respond(200, loadFixture('GSPC.json'))(url, init);
    };
    const q = await fetchQuote('^GSPC', f);
    expect(q.symbol).toBe('^GSPC');
    expect(seenUrl).toBe(
      'https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=1d&interval=5m&includePrePost=false',
    );
    expect(seenUa).toBe('Mozilla/5.0 (compatible; market-monitor/0.1)');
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
