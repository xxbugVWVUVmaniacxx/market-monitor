import { mapLimit } from '../shared/concurrency';
import { classifyError } from '../shared/errors';
import { backoffMs } from '../shared/market';
import { evictUnused, pairKey, pairsToFetch } from '../shared/range-cache';
import type { Pair, RangeCache } from '../shared/range-cache';
import { rangeMaxAgeMs } from '../shared/ranges';
import type { RangeKey, RangeSeries } from '../shared/types';

const CONCURRENCY = 4;

export interface RangeFetcherDeps {
  fetchSeries(symbol: string, range: RangeKey): Promise<RangeSeries>;
  /** May anything be fetched right now? (fetch gate) */
  allowed(): boolean;
  /** Cache changed (new series or failure): re-render. */
  onUpdate(): void;
  /** Persist the cache (atomic write); errors are the caller's to log. */
  save(cache: RangeCache): void;
  initial?: RangeCache;
  now?: () => number;
}

interface Failure {
  level: number;
  retryAt: number;
}

/**
 * Range history (5D/1M/6M/1Y) per distinct (symbol, range) pair. A pair is
 * fetched only when first needed or past its max age, never on the live poll
 * cadence; the cache survives restarts. Failures keep the last good series
 * and back off per pair (15 s, 30 s, ... 5 min; not-found waits a max age).
 */
export class RangeFetcher {
  private cache: RangeCache;
  private readonly inFlight = new Set<string>();
  private readonly failures = new Map<string, Failure>();
  private readonly now: () => number;

  constructor(private readonly deps: RangeFetcherDeps) {
    this.cache = { ...(deps.initial ?? {}) };
    this.now = deps.now ?? Date.now;
  }

  get(symbol: string, range: RangeKey): RangeSeries | undefined {
    return this.cache[pairKey(symbol, range)]?.series;
  }

  entries(): RangeCache {
    return { ...this.cache };
  }

  /** Mark pairs as used now (keeps them from the 7-day eviction). */
  touch(pairs: readonly Pair[]): void {
    const now = this.now();
    for (const p of pairs) {
      const e = this.cache[pairKey(p.symbol, p.range)];
      if (e) e.usedAt = now;
    }
  }

  /** Pairs that `ensure` would fetch now (missing or stale, not in flight, not backing off). */
  due(needed: readonly Pair[]): Pair[] {
    const now = this.now();
    return pairsToFetch(needed, this.cache, now).filter((p) => {
      const key = pairKey(p.symbol, p.range);
      if (this.inFlight.has(key)) return false;
      const f = this.failures.get(key);
      return !f || now >= f.retryAt;
    });
  }

  /** Fetch whatever of `needed` is due, if the gate allows. */
  async ensure(needed: readonly Pair[]): Promise<void> {
    if (!this.deps.allowed()) return;
    this.touch(needed);
    const todo = this.due(needed);
    if (todo.length === 0) return;
    for (const p of todo) this.inFlight.add(pairKey(p.symbol, p.range));
    try {
      await mapLimit(todo, CONCURRENCY, async (p) => {
        const key = pairKey(p.symbol, p.range);
        try {
          const series = await this.deps.fetchSeries(p.symbol, p.range);
          const now = this.now();
          this.cache[key] = { symbol: p.symbol, range: p.range, series, fetchedAt: now, usedAt: now };
          this.failures.delete(key);
        } catch (e) {
          const level = (this.failures.get(key)?.level ?? 0) + 1;
          const wait = classifyError(e) === 'not-found' ? (rangeMaxAgeMs(p.range) ?? 0) : backoffMs(level);
          this.failures.set(key, { level, retryAt: this.now() + wait });
        } finally {
          this.inFlight.delete(key);
        }
      });
    } finally {
      this.cache = evictUnused(this.cache, this.now());
      try {
        this.deps.save(this.cache);
      } catch (e) {
        console.error('Failed to save range cache:', e);
      }
      this.deps.onUpdate();
    }
  }
}
