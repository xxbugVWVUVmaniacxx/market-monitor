import { describe, expect, it } from 'vitest';
import {
  evictUnused,
  isFresh,
  neededPairs,
  pairKey,
  pairsToFetch,
  serializeRangeCache,
  validateRangeCache,
} from '../src/shared/range-cache';
import type { CacheEntry, RangeCache } from '../src/shared/range-cache';
import type { Section } from '../src/shared/types';

const MIN = 60_000;
const H = 60 * MIN;
const DAY = 24 * H;
const NOW = 1_800_000_000_000;

function sec(id: string, range: Section['range'], symbols: string[], collapsed = false): Section {
  return { id, name: id, range, collapsed, symbols };
}

function entry(symbol: string, range: CacheEntry['range'], fetchedAt: number, usedAt = fetchedAt): CacheEntry {
  return { symbol, range, fetchedAt, usedAt, series: { baseline: 1, points: [{ t: 1, c: 1 }], low: 1, high: 1 } };
}

describe('neededPairs', () => {
  it('dedupes (symbol, range) across sections, skips 1D and collapsed sections', () => {
    const pairs = neededPairs({
      sections: [
        sec('a', '5D', ['AAPL', 'MSFT']),
        sec('b', '5D', ['AAPL']),
        sec('c', '1Y', ['AAPL']),
        sec('d', '1D', ['SPY']),
        sec('e', '6M', ['NVDA'], true),
      ],
    });
    expect(pairs).toEqual([
      { symbol: 'AAPL', range: '5D' },
      { symbol: 'MSFT', range: '5D' },
      { symbol: 'AAPL', range: '1Y' },
    ]);
  });
});

describe('freshness and what to fetch', () => {
  it('is fresh until the max age (5D 60 min, 1M 6 h, 6M/1Y 24 h)', () => {
    expect(isFresh({ fetchedAt: NOW - 59 * MIN }, '5D', NOW)).toBe(true);
    expect(isFresh({ fetchedAt: NOW - 60 * MIN }, '5D', NOW)).toBe(false);
    expect(isFresh({ fetchedAt: NOW - 5 * H }, '1M', NOW)).toBe(true);
    expect(isFresh({ fetchedAt: NOW - 6 * H }, '1M', NOW)).toBe(false);
    expect(isFresh({ fetchedAt: NOW - 23 * H }, '6M', NOW)).toBe(true);
    expect(isFresh({ fetchedAt: NOW - 24 * H }, '1Y', NOW)).toBe(false);
  });
  it('treats a fetch time in the future (clock change) as stale', () => {
    expect(isFresh({ fetchedAt: NOW + MIN }, '1Y', NOW)).toBe(false);
  });
  it('fetches only missing or stale pairs', () => {
    const cache: RangeCache = {
      [pairKey('AAPL', '5D')]: entry('AAPL', '5D', NOW - 10 * MIN),
      [pairKey('MSFT', '5D')]: entry('MSFT', '5D', NOW - 2 * H),
    };
    const needed = [
      { symbol: 'AAPL', range: '5D' as const },
      { symbol: 'MSFT', range: '5D' as const },
      { symbol: 'NVDA', range: '5D' as const },
    ];
    expect(pairsToFetch(needed, cache, NOW).map((p) => p.symbol)).toEqual(['MSFT', 'NVDA']);
  });
});

describe('disk cache validation', () => {
  it('round-trips', () => {
    const cache: RangeCache = { [pairKey('AAPL', '1Y')]: entry('AAPL', '1Y', NOW - H) };
    const json = JSON.parse(JSON.stringify(serializeRangeCache(cache))) as unknown;
    expect(validateRangeCache(json, NOW)).toEqual(cache);
  });
  it('discards a corrupt file or bad entries silently', () => {
    for (const bad of [undefined, null, 'x', 42, [], {}, { version: 2, entries: [] }, { version: 1, entries: 'x' }]) {
      expect(validateRangeCache(bad, NOW)).toEqual({});
    }
    const good = entry('AAPL', '5D', NOW);
    const json = {
      version: 1,
      entries: [
        good,
        { ...good, symbol: 'bad symbol' },
        { ...good, range: '1D' },
        { ...good, fetchedAt: 'x' },
        { ...good, series: { baseline: null, points: [] } },
        { ...good, symbol: 'MSFT', series: { ...good.series, points: [{ t: 1 }] } },
        null,
      ],
    };
    expect(Object.keys(validateRangeCache(json, NOW))).toEqual([pairKey('AAPL', '5D')]);
  });
  it('evicts entries unused for 7 days', () => {
    const cache: RangeCache = {
      a: entry('AAPL', '1Y', NOW - 10 * DAY, NOW - 6 * DAY),
      b: entry('MSFT', '1Y', NOW - 10 * DAY, NOW - 7 * DAY),
    };
    expect(Object.keys(evictUnused(cache, NOW))).toEqual(['a']);
    expect(Object.keys(validateRangeCache(serializeRangeCache(cache), NOW))).toEqual([pairKey('AAPL', '1Y')]);
  });
});
