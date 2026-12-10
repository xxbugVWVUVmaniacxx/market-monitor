import { mapLimit } from '../shared/concurrency';
import { classifyError } from '../shared/errors';
import type { LiveSnapshot } from '../shared/live-cache';
import { FALLBACK_STATUS_SYMBOL, marketStatus, pickStatusQuote, pollIntervalMs } from '../shared/market';
import type { MarketStatus, PollError, PollSnapshot, Quote, TradingPeriod } from '../shared/types';

const CONCURRENCY = 4;

export interface PollerDeps {
  fetchQuote(symbol: string): Promise<Quote>;
  getSymbols(): readonly string[];
  onUpdate(snapshot: PollSnapshot): void;
  /** May a cycle start now? (fetch gate; default: always) */
  allowed?: () => boolean;
  /** Delay until the next cycle, or null for "do not schedule" (default: v0.1 cadence). */
  interval?: (status: MarketStatus, backoffLevel: number) => number | null;
  now?: () => number;
}

/**
 * Polls all distinct symbols (concurrency 4) for the live 1D quote, keeps the
 * last good quote per symbol, derives US market status and schedules the
 * next cycle. Failed cycles (HTTP 429 / network) back off exponentially;
 * success resets it. The fetch gate decides whether and how often it runs.
 */
export class Poller {
  private quotes: Record<string, Quote> = {};
  private errors: PollError[] = [];
  private status: MarketStatus = 'closed';
  private statusPeriod: TradingPeriod | null = null;
  private updatedAt: number | null = null;
  private lastAttemptAt: number | null = null;
  private backoffLevel = 0;
  private fallbackStatusQuote: Quote | null = null;
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<void> | null = null;
  private rerun = false;
  private running = false;
  private readonly now: () => number;
  private readonly allowed: () => boolean;
  private readonly interval: (status: MarketStatus, backoffLevel: number) => number | null;

  constructor(private readonly deps: PollerDeps) {
    this.now = deps.now ?? Date.now;
    this.allowed = deps.allowed ?? (() => true);
    this.interval = deps.interval ?? pollIntervalMs;
  }

  /** Allow scheduling and run or schedule the next cycle as the gate allows. */
  start(): void {
    this.running = true;
    this.reschedule();
  }

  stop(): void {
    this.running = false;
    this.clearTimer();
  }

  /** Stop timers; an in-flight cycle finishes but schedules nothing new while not allowed. */
  pause(): void {
    this.clearTimer();
  }

  get backoff(): number {
    return this.backoffLevel;
  }

  get lastSuccessAt(): number | null {
    return this.updatedAt;
  }

  get pending(): boolean {
    return this.timer !== null;
  }

  get busy(): boolean {
    return this.inFlight !== null;
  }

  snapshot(): PollSnapshot {
    const symbols = new Set(this.deps.getSymbols());
    const quotes: Record<string, Quote> = {};
    for (const [s, q] of Object.entries(this.quotes)) if (symbols.has(s)) quotes[s] = q;
    return {
      quotes,
      status: this.status,
      updatedAt: this.updatedAt,
      errors: this.errors.filter((e) => symbols.has(e.symbol)),
    };
  }

  /** What is persisted to `live-cache.json`. */
  persistable(): LiveSnapshot {
    return { quotes: this.snapshot().quotes, tradingPeriod: this.statusPeriod, updatedAt: this.updatedAt };
  }

  /** Restore a persisted snapshot (startup, before any fetch). */
  restore(s: LiveSnapshot): void {
    this.quotes = { ...s.quotes };
    this.statusPeriod = s.tradingPeriod;
    this.updatedAt = s.updatedAt;
    this.status = marketStatus(this.now(), this.statusPeriod);
  }

  quote(symbol: string): Quote | undefined {
    return this.quotes[symbol];
  }

  /** Seed a freshly validated quote (e.g. right after `addSymbol`). */
  setQuote(symbol: string, quote: Quote): void {
    this.quotes[symbol] = quote;
    this.errors = this.errors.filter((e) => e.symbol !== symbol);
  }

  /** Recompute the market badge from the cached trading period (no network). Returns true if it changed. */
  refreshStatus(): boolean {
    const next = marketStatus(this.now(), this.statusPeriod);
    if (next === this.status) return false;
    this.status = next;
    return true;
  }

  /** Run a cycle now if the gate allows. If one is in flight, another runs right after it. */
  pollNow(): Promise<void> {
    if (this.inFlight) {
      this.rerun = true;
      return this.inFlight;
    }
    this.clearTimer();
    if (!this.allowed()) return Promise.resolve();
    this.inFlight = this.cycle()
      .catch((e: unknown) => console.error('Poll cycle failed:', e))
      .finally(() => {
        this.inFlight = null;
        if (this.rerun && this.allowed()) {
          this.rerun = false;
          void this.pollNow();
        } else {
          this.rerun = false;
          this.schedule();
        }
      });
    return this.inFlight;
  }

  /**
   * Re-plan the next cycle for the current gate mode: due relative to the
   * last attempt (run now if already due), or nothing when not allowed.
   */
  reschedule(): void {
    if (!this.running || this.inFlight) return;
    this.clearTimer();
    if (!this.allowed()) return;
    const every = this.interval(this.status, this.backoffLevel);
    if (every === null) return;
    const due = this.lastAttemptAt === null ? 0 : this.lastAttemptAt + every - this.now();
    if (due <= 0) void this.pollNow();
    else this.timer = setTimeout(() => void this.pollNow(), due);
  }

  private async cycle(): Promise<void> {
    this.lastAttemptAt = this.now();
    const symbols = [...this.deps.getSymbols()];
    const errors: PollError[] = [];
    let failed = false;

    await mapLimit(symbols, CONCURRENCY, async (symbol) => {
      try {
        this.quotes[symbol] = await this.deps.fetchQuote(symbol);
      } catch (e) {
        const kind = classifyError(e);
        if (kind === 'network' || kind === 'rate-limit') failed = true;
        errors.push({ symbol, kind, message: e instanceof Error ? e.message : String(e) });
      }
    });

    const current = new Set(this.deps.getSymbols());
    for (const s of Object.keys(this.quotes)) if (!current.has(s)) delete this.quotes[s];

    let statusQuote = pickStatusQuote(symbols, this.quotes);
    if (!statusQuote) {
      try {
        this.fallbackStatusQuote = await this.deps.fetchQuote(FALLBACK_STATUS_SYMBOL);
      } catch (e) {
        const kind = classifyError(e);
        if (kind === 'network' || kind === 'rate-limit') failed = true;
      }
      statusQuote = this.fallbackStatusQuote;
    }

    this.errors = errors;
    if (statusQuote?.tradingPeriod) this.statusPeriod = statusQuote.tradingPeriod;
    this.status = marketStatus(this.now(), this.statusPeriod);
    this.backoffLevel = failed ? this.backoffLevel + 1 : 0;
    if (!failed) this.updatedAt = this.now();
    this.deps.onUpdate(this.snapshot());
  }

  private schedule(): void {
    if (!this.running) return;
    this.clearTimer();
    if (!this.allowed()) return;
    const every = this.interval(this.status, this.backoffLevel);
    if (every !== null) this.timer = setTimeout(() => void this.pollNow(), every);
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
