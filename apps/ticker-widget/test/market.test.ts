import { describe, expect, it } from 'vitest';
import { marketStatus, pickStatusQuote, pollIntervalMs } from '../src/shared/market';
import { parseChartResponse } from '../src/shared/parse';
import type { TradingPeriod } from '../src/shared/types';
import { loadFixture } from './helpers';

// Friday 2026-12-04 (EST, UTC-5): pre 04:00, regular 09:30–16:00, post until 20:00.
const tp: TradingPeriod = {
  pre: { start: 1796374800, end: 1796394600 },
  regular: { start: 1796394600, end: 1796418000 },
  post: { start: 1796418000, end: 1796432400 },
};
const at = (s: number) => s * 1000;

describe('marketStatus', () => {
  it('is pre during pre-market', () => {
    expect(marketStatus(at(tp.pre.start), tp)).toBe('pre');
    expect(marketStatus(at(tp.pre.end - 1), tp)).toBe('pre');
  });
  it('is open during the regular session (start inclusive)', () => {
    expect(marketStatus(at(tp.regular.start), tp)).toBe('open');
    expect(marketStatus(at(tp.regular.start + 3600), tp)).toBe('open');
    expect(marketStatus(at(tp.regular.end) - 1, tp)).toBe('open');
  });
  it('is after during post-market (regular end is exclusive)', () => {
    expect(marketStatus(at(tp.regular.end), tp)).toBe('after');
    expect(marketStatus(at(tp.post.end - 1), tp)).toBe('after');
  });
  it('is closed before pre and after post', () => {
    expect(marketStatus(at(tp.pre.start - 1), tp)).toBe('closed');
    expect(marketStatus(at(tp.post.end), tp)).toBe('closed');
  });
  it('is closed on the weekend (outside all ranges)', () => {
    const saturdayNoonEt = at(tp.regular.start + 24 * 3600 + 2.5 * 3600);
    const sundayEvening = at(tp.regular.start + 2 * 24 * 3600 + 9 * 3600);
    expect(marketStatus(saturdayNoonEt, tp)).toBe('closed');
    expect(marketStatus(sundayEvening, tp)).toBe('closed');
  });
  it('is closed without a trading period', () => {
    expect(marketStatus(Date.now(), null)).toBe('closed');
  });
  it('works with the AAPL fixture', () => {
    const q = parseChartResponse(loadFixture('AAPL.json'), 'AAPL');
    expect(marketStatus(at(q.tradingPeriod!.regular.start + 60), q.tradingPeriod)).toBe('open');
  });
});

describe('pollIntervalMs', () => {
  it('polls every 15 s while open and every 5 min otherwise', () => {
    expect(pollIntervalMs('open', 0)).toBe(15_000);
    expect(pollIntervalMs('pre', 0)).toBe(300_000);
    expect(pollIntervalMs('after', 0)).toBe(300_000);
    expect(pollIntervalMs('closed', 0)).toBe(300_000);
  });
  it('backs off 15 s -> 30 s -> 60 s ... capped at 5 min', () => {
    expect(pollIntervalMs('open', 1)).toBe(15_000);
    expect(pollIntervalMs('open', 2)).toBe(30_000);
    expect(pollIntervalMs('open', 3)).toBe(60_000);
    expect(pollIntervalMs('open', 4)).toBe(120_000);
    expect(pollIntervalMs('open', 5)).toBe(240_000);
    expect(pollIntervalMs('open', 6)).toBe(300_000);
    expect(pollIntervalMs('closed', 50)).toBe(300_000);
    expect(pollIntervalMs('open', 1e9)).toBe(300_000);
  });
});

describe('pickStatusQuote', () => {
  const aapl = parseChartResponse(loadFixture('AAPL.json'), 'AAPL');
  const btc = parseChartResponse(loadFixture('BTC-USD.json'), 'BTC-USD');
  const gspc = parseChartResponse(loadFixture('GSPC.json'), '^GSPC');

  it('returns the first US-listed quote in watchlist order', () => {
    expect(pickStatusQuote(['BTC-USD', '^GSPC', 'AAPL'], { AAPL: aapl, 'BTC-USD': btc, '^GSPC': gspc })).toBe(gspc);
  });
  it('returns null when nothing is US-listed', () => {
    expect(pickStatusQuote(['BTC-USD'], { 'BTC-USD': btc })).toBeNull();
    expect(pickStatusQuote([], {})).toBeNull();
  });
});
