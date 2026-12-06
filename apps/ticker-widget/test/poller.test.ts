import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Poller } from '../src/main/poller';
import { NetworkError, RateLimitError, SymbolNotFoundError } from '../src/shared/errors';
import { parseChartResponse } from '../src/shared/parse';
import type { PollSnapshot, Quote } from '../src/shared/types';
import { loadFixture } from './helpers';

const AAPL = parseChartResponse(loadFixture('AAPL.json'), 'AAPL');
const SPY = parseChartResponse(loadFixture('SPY.json'), 'SPY');
const BTC = parseChartResponse(loadFixture('BTC-USD.json'), 'BTC-USD');
const OPEN_TIME = (AAPL.tradingPeriod!.regular.start + 600) * 1000;

function setup(symbols: string[], impl: (s: string) => Promise<Quote>, now = OPEN_TIME) {
  const updates: PollSnapshot[] = [];
  const fetchQuote = vi.fn(impl);
  const poller = new Poller({ fetchQuote, getSymbols: () => symbols, onUpdate: (s) => updates.push(s), now: () => now });
  return { poller, updates, fetchQuote };
}

describe('Poller', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fetches every symbol and derives status from the first US-listed quote', async () => {
    const { poller, updates, fetchQuote } = setup(['BTC-USD', 'AAPL'], (s) =>
      Promise.resolve(s === 'AAPL' ? AAPL : BTC),
    );
    await poller.pollNow();
    expect(fetchQuote).toHaveBeenCalledTimes(2);
    const snap = updates.at(-1)!;
    expect(Object.keys(snap.quotes).sort()).toEqual(['AAPL', 'BTC-USD']);
    expect(snap.status).toBe('open');
    expect(snap.updatedAt).toBe(OPEN_TIME);
    expect(snap.errors).toEqual([]);
  });

  it('fetches SPY silently when the watchlist has no US-listed quote', async () => {
    const { poller, updates, fetchQuote } = setup(['BTC-USD'], (s) => Promise.resolve(s === 'SPY' ? SPY : BTC));
    await poller.pollNow();
    expect(fetchQuote.mock.calls.map((c) => c[0])).toEqual(['BTC-USD', 'SPY']);
    expect(Object.keys(updates.at(-1)!.quotes)).toEqual(['BTC-USD']);
    expect(updates.at(-1)!.status).toBe('open');
  });

  it('fetches SPY for status with an empty watchlist', async () => {
    const { poller, updates, fetchQuote } = setup([], () => Promise.resolve(SPY), (SPY.tradingPeriod!.post.end + 10) * 1000);
    await poller.pollNow();
    expect(fetchQuote).toHaveBeenCalledWith('SPY');
    expect(updates.at(-1)!.status).toBe('closed');
  });

  it('keeps the last good quote on failure and backs off, resetting on success', async () => {
    let fail = false;
    const { poller, updates } = setup(['AAPL'], () => (fail ? Promise.reject(new NetworkError('offline')) : Promise.resolve(AAPL)));
    await poller.pollNow();
    expect(poller.backoff).toBe(0);
    const firstUpdated = updates.at(-1)!.updatedAt;

    fail = true;
    await poller.pollNow();
    expect(poller.backoff).toBe(1);
    expect(updates.at(-1)!.quotes.AAPL).toBe(AAPL);
    expect(updates.at(-1)!.errors[0]).toMatchObject({ symbol: 'AAPL', kind: 'network' });
    expect(updates.at(-1)!.updatedAt).toBe(firstUpdated);
    await poller.pollNow();
    expect(poller.backoff).toBe(2);

    fail = false;
    await poller.pollNow();
    expect(poller.backoff).toBe(0);
    expect(updates.at(-1)!.errors).toEqual([]);
  });

  it('treats HTTP 429 as a failed cycle', async () => {
    const { poller } = setup(['AAPL'], () => Promise.reject(new RateLimitError()));
    await poller.pollNow();
    expect(poller.backoff).toBe(1);
  });

  it('does not back off for a not-found symbol', async () => {
    const { poller, updates } = setup(['AAPL', 'GONE'], (s) =>
      s === 'GONE' ? Promise.reject(new SymbolNotFoundError(s)) : Promise.resolve(AAPL),
    );
    await poller.pollNow();
    expect(poller.backoff).toBe(0);
    expect(updates.at(-1)!.errors).toEqual([expect.objectContaining({ symbol: 'GONE', kind: 'not-found' })]);
  });

  it('schedules the next poll by status (15 s while open)', async () => {
    const { poller, fetchQuote } = setup(['AAPL'], () => Promise.resolve(AAPL));
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchQuote).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(fetchQuote).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchQuote).toHaveBeenCalledTimes(2);
    poller.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchQuote).toHaveBeenCalledTimes(2);
  });

  it('schedules every 5 min when closed', async () => {
    const closed = (AAPL.tradingPeriod!.post.end + 3600) * 1000;
    const { poller, fetchQuote } = setup(['AAPL'], () => Promise.resolve(AAPL), closed);
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(299_000);
    expect(fetchQuote).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetchQuote).toHaveBeenCalledTimes(2);
    poller.stop();
  });

  it('drops quotes for removed symbols from snapshots', async () => {
    const symbols = ['AAPL', 'BTC-USD'];
    const { poller } = setup(symbols, (s) => Promise.resolve(s === 'AAPL' ? AAPL : BTC));
    await poller.pollNow();
    symbols.splice(1, 1);
    expect(Object.keys(poller.snapshot().quotes)).toEqual(['AAPL']);
  });
});
