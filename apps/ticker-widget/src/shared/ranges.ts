// No local imports: this file is also loaded directly by Node in scripts/.

/**
 * Time ranges a section can show, and every knob that controls how much
 * market data the widget transfers. Owner principle: minimize data transfer.
 * This object is the single place to experiment with intervals and refresh
 * ages (brief 02 §3).
 */
export type RangeKey = '1D' | '5D' | '1M' | '6M' | '1Y';

export const RANGE_KEYS: readonly RangeKey[] = ['1D', '5D', '1M', '6M', '1Y'];

export interface RangeQuery {
  /** Yahoo `range` parameter. */
  range: string;
  /** Yahoo `interval` parameter: the coarsest that still draws a readable ~120 px sparkline. */
  interval: string;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const DATA_CONFIG = {
  /** Range -> Yahoo query. 1D is the live poll (unchanged from v0.1). */
  query: {
    '1D': { range: '1d', interval: '5m' },
    '5D': { range: '5d', interval: '60m' },
    '1M': { range: '1mo', interval: '1d' },
    '6M': { range: '6mo', interval: '1wk' },
    '1Y': { range: '1y', interval: '1wk' },
  } satisfies Record<RangeKey, RangeQuery>,
  /** A cached range series is reused until it is older than this (1D is the live poll instead). */
  maxAgeMs: {
    '5D': 60 * MINUTE,
    '1M': 6 * HOUR,
    '6M': 24 * HOUR,
    '1Y': 24 * HOUR,
  } satisfies Record<Exclude<RangeKey, '1D'>, number>,
  /** Opt-in background updates (window visible but not focused). */
  backgroundPollMs: { open: 2 * MINUTE, closed: 15 * MINUTE },
  /** On focus, skip the catch-up fetch if the last successful live poll is younger than this. */
  focusCatchUpMs: 15_000,
  /** Market badge is recomputed from the cached trading period this often (no network). */
  badgeTickMs: 15_000,
  /** Range cache entries not used for this long are dropped. */
  rangeCacheEvictMs: 7 * DAY,
  /** Any series is downsampled to at most this many points before it reaches the renderer. */
  maxSeriesPoints: 120,
} as const;

export function isRangeKey(v: unknown): v is RangeKey {
  return typeof v === 'string' && (RANGE_KEYS as readonly string[]).includes(v);
}

export function rangeQuery(range: RangeKey): RangeQuery {
  return DATA_CONFIG.query[range];
}

/** Max age of a cached range series; 1D has none (it comes from the live poll). */
export function rangeMaxAgeMs(range: RangeKey): number | null {
  return range === '1D' ? null : DATA_CONFIG.maxAgeMs[range];
}
