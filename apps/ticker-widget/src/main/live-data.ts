import { FetchGate, backgroundIntervalMs, liveIntervalMs, needsCatchUp } from '../shared/fetch-gate';
import type { GateInputs } from '../shared/fetch-gate';
import { serializeLiveSnapshot, validateLiveSnapshot } from '../shared/live-cache';
import { evictUnused, neededPairs, serializeRangeCache, validateRangeCache } from '../shared/range-cache';
import type { RangeCache } from '../shared/range-cache';
import { DATA_CONFIG } from '../shared/ranges';
import { buildSectionViews } from '../shared/rows';
import { allSymbols } from '../shared/settings';
import type { LiveInfo, SectionView, Settings } from '../shared/types';
import { readJsonFile, writeJsonAtomic } from './json-file';
import type { MarketDataSource } from './market-data';
import { Poller } from './poller';
import { RangeFetcher } from './range-fetcher';

export interface LiveDataOptions {
  data: MarketDataSource;
  getSettings(): Settings;
  /** Something the renderer shows changed. */
  onChange(): void;
  /** Initial focus (test modes assume focus). */
  focused: boolean;
  /** `userData/live-cache.json` and `userData/range-cache.json` (null = not persisted). */
  liveCacheFile: string | null;
  rangeCacheFile: string | null;
  now?: () => number;
}

/**
 * Everything that fetches market data, behind the fetch gate (brief 02 §3):
 * the live 1D poller, range history with its disk cache, the persisted live
 * snapshot and the offline market-badge tick. No Electron imports.
 */
export class LiveData {
  readonly gate: FetchGate;
  readonly poller: Poller;
  readonly ranges: RangeFetcher;
  private badgeTimer: NodeJS.Timeout | null = null;
  private readonly now: () => number;

  constructor(private readonly opts: LiveDataOptions) {
    this.now = opts.now ?? Date.now;
    this.gate = new FetchGate({ focused: opts.focused, backgroundUpdates: opts.getSettings().backgroundUpdates });
    this.poller = new Poller({
      fetchQuote: (s) => opts.data.fetchQuote(s),
      getSymbols: () => allSymbols(opts.getSettings()),
      onUpdate: () => this.onLiveUpdate(),
      allowed: () => this.gate.open,
      interval: (status, backoff) => liveIntervalMs(this.gate.mode, status, backoff),
      now: this.now,
    });
    // Startup: render the last snapshot with its true age; fetch nothing until focused.
    const live = opts.liveCacheFile ? validateLiveSnapshot(readJsonFile(opts.liveCacheFile)) : null;
    if (live) this.poller.restore(live);
    const initial: RangeCache = opts.rangeCacheFile ? validateRangeCache(readJsonFile(opts.rangeCacheFile), this.now()) : {};
    this.ranges = new RangeFetcher({
      fetchSeries: (s, r) => opts.data.fetchSeries(s, r),
      allowed: () => this.gate.open,
      onUpdate: () => opts.onChange(),
      save: (cache) => this.saveRangeCache(cache),
      initial,
      now: this.now,
    });
  }

  /** Start live polling and the offline badge tick; nothing is fetched until the gate opens. */
  start(): void {
    this.poller.start();
    void this.ensureRanges();
    this.badgeTimer = setInterval(() => this.tickBadge(), DATA_CONFIG.badgeTickMs);
  }

  stop(): void {
    this.poller.stop();
    if (this.badgeTimer) clearInterval(this.badgeTimer);
    this.badgeTimer = null;
  }

  /** Recompute the market badge from the cached trading period (no network). */
  tickBadge(): void {
    if (this.poller.refreshStatus()) {
      this.poller.reschedule(); // the cadence depends on the status
      this.opts.onChange();
    }
  }

  /**
   * Apply a gate change. Gaining focus fetches at once unless the last
   * successful poll is under 15 s old, and fetches any stale range series;
   * losing it stops timers (in-flight requests finish, nothing new starts)
   * or, with background updates on and the window visible, switches to the
   * slow cadence.
   */
  applyGate(patch: Partial<GateInputs>): void {
    const { prev, next, gainedFocus } = this.gate.set(patch);
    if (gainedFocus) {
      if (needsCatchUp(this.poller.lastSuccessAt, this.now())) void this.poller.pollNow();
      else this.poller.reschedule();
      void this.ensureRanges();
    } else if (next === 'paused') {
      this.poller.pause();
    } else if (prev !== next) {
      this.poller.reschedule();
      void this.ensureRanges();
    }
    if (prev !== next) this.opts.onChange();
  }

  /** Resume from sleep: fetch only if the window is focused. */
  onResume(): void {
    if (!this.gate.inputs.focused) return;
    void this.poller.pollNow();
    void this.ensureRanges();
  }

  /** Fetch range series that are needed (expanded sections) and missing or stale. */
  ensureRanges(): Promise<void> {
    return this.ranges.ensure(neededPairs(this.opts.getSettings()));
  }

  sectionViews(): SectionView[] {
    return buildSectionViews(this.opts.getSettings(), this.poller.snapshot().quotes, (s, r) => this.ranges.get(s, r));
  }

  info(): LiveInfo {
    const snap = this.poller.snapshot();
    const mode = this.gate.mode;
    return {
      status: snap.status,
      updatedAt: snap.updatedAt,
      retrying: snap.errors.some((e) => e.kind === 'network' || e.kind === 'rate-limit'),
      mode,
      backgroundEveryMs: mode === 'background' ? backgroundIntervalMs(snap.status) : null,
    };
  }

  /** Persist the range cache once more (usage times) on quit. */
  saveOnQuit(): void {
    try {
      this.saveRangeCache(evictUnused(this.ranges.entries(), this.now()));
    } catch (e) {
      console.error('Failed to save range cache on quit:', e);
    }
  }

  private onLiveUpdate(): void {
    this.saveLiveCache();
    void this.ensureRanges();
    this.opts.onChange();
  }

  private saveLiveCache(): void {
    if (!this.opts.liveCacheFile) return;
    try {
      writeJsonAtomic(this.opts.liveCacheFile, serializeLiveSnapshot(this.poller.persistable()));
    } catch (e) {
      console.error('Failed to save live cache:', e);
    }
  }

  private saveRangeCache(cache: RangeCache): void {
    if (this.opts.rangeCacheFile) writeJsonAtomic(this.opts.rangeCacheFile, serializeRangeCache(cache));
  }
}
