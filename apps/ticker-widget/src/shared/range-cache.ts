/**
 * Which (symbol, range) history series are needed and which must be
 * (re)fetched, plus validation of the on-disk cache. Pure.
 */
import { DATA_CONFIG, isRangeKey, rangeMaxAgeMs } from './ranges';
import { normalizeSymbol } from './symbols';
import type { RangeKey, RangeSeries, Settings, SparkPoint } from './types';

export type HistoryRange = Exclude<RangeKey, '1D'>;

export interface Pair {
  symbol: string;
  range: HistoryRange;
}

export interface CacheEntry {
  symbol: string;
  range: HistoryRange;
  series: RangeSeries;
  /** Epoch ms of the fetch that produced `series`. */
  fetchedAt: number;
  /** Epoch ms the pair was last needed by a visible section. */
  usedAt: number;
}

export type RangeCache = Record<string, CacheEntry>;

export function pairKey(symbol: string, range: RangeKey): string {
  return `${range}|${symbol}`;
}

/**
 * Distinct (symbol, range) pairs with range != 1D across non-collapsed
 * sections. Sections sharing a pair share one entry; collapsed sections
 * need nothing extra.
 */
export function neededPairs(settings: Pick<Settings, 'sections'>): Pair[] {
  const out = new Map<string, Pair>();
  for (const sec of settings.sections) {
    if (sec.collapsed || sec.range === '1D') continue;
    const range = sec.range;
    for (const symbol of sec.symbols) out.set(pairKey(symbol, range), { symbol, range });
  }
  return [...out.values()];
}

/** True while the entry is younger than its range's max age (a fetch time in the future counts as stale). */
export function isFresh(entry: Pick<CacheEntry, 'fetchedAt'>, range: HistoryRange, now: number): boolean {
  const age = now - entry.fetchedAt;
  return age >= 0 && age < (rangeMaxAgeMs(range) ?? 0);
}

/** Needed pairs that are missing from the cache or past their max age. */
export function pairsToFetch(needed: readonly Pair[], cache: Readonly<RangeCache>, now: number): Pair[] {
  return needed.filter((p) => {
    const e = cache[pairKey(p.symbol, p.range)];
    return !e || !isFresh(e, p.range, now);
  });
}

/** Drop entries not used for 7 days. */
export function evictUnused(cache: Readonly<RangeCache>, now: number): RangeCache {
  const out: RangeCache = {};
  for (const [k, e] of Object.entries(cache)) {
    if (now - e.usedAt < DATA_CONFIG.rangeCacheEvictMs) out[k] = e;
  }
  return out;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function validatePoints(v: unknown): SparkPoint[] | null {
  if (!Array.isArray(v)) return null;
  const out: SparkPoint[] = [];
  for (const p of v) {
    if (typeof p !== 'object' || p === null) return null;
    const t = num((p as Record<string, unknown>).t);
    const c = num((p as Record<string, unknown>).c);
    if (t === null || c === null) return null;
    out.push({ t, c });
  }
  return out.length <= DATA_CONFIG.maxSeriesPoints ? out : null;
}

function validateEntry(v: unknown): CacheEntry | null {
  if (typeof v !== 'object' || v === null) return null;
  const r = v as Record<string, unknown>;
  const symbol = normalizeSymbol(r.symbol);
  if (!symbol || symbol !== r.symbol || !isRangeKey(r.range) || r.range === '1D') return null;
  const fetchedAt = num(r.fetchedAt);
  const usedAt = num(r.usedAt);
  if (fetchedAt === null || usedAt === null) return null;
  const s = r.series;
  if (typeof s !== 'object' || s === null) return null;
  const sr = s as Record<string, unknown>;
  const baseline = num(sr.baseline);
  const points = validatePoints(sr.points);
  if (baseline === null || points === null) return null;
  const low = sr.low === null ? null : num(sr.low);
  const high = sr.high === null ? null : num(sr.high);
  if ((sr.low !== null && low === null) || (sr.high !== null && high === null)) return null;
  return { symbol, range: r.range, fetchedAt, usedAt, series: { baseline, points, low, high } };
}

/**
 * Read `range-cache.json` content. Anything that is not the expected shape
 * is discarded silently (a bad entry, or the whole file if it is not a
 * cache); entries unused for 7 days are dropped.
 */
export function validateRangeCache(json: unknown, now: number): RangeCache {
  if (typeof json !== 'object' || json === null) return {};
  const r = json as Record<string, unknown>;
  if (r.version !== 1 || !Array.isArray(r.entries)) return {};
  const out: RangeCache = {};
  for (const item of r.entries) {
    const e = validateEntry(item);
    if (e) out[pairKey(e.symbol, e.range)] = e;
  }
  return evictUnused(out, now);
}

export function serializeRangeCache(cache: Readonly<RangeCache>): { version: 1; entries: CacheEntry[] } {
  return { version: 1, entries: Object.values(cache) };
}
