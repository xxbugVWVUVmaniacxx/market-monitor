import { mapLimit } from '../shared/concurrency';
import { classifyError } from '../shared/errors';
import { FALLBACK_STATUS_SYMBOL, marketStatus, pickStatusQuote, pollIntervalMs } from '../shared/market';
import type { MarketStatus, PollError, PollSnapshot, Quote } from '../shared/types';

const CONCURRENCY = 4;

export interface PollerDeps {
  fetchQuote(symbol: string): Promise<Quote>;
  getSymbols(): readonly string[];
  onUpdate(snapshot: PollSnapshot): void;
  now?: () => number;
}

/**
 * Polls all watchlist symbols (concurrency 4), keeps the last good quote per
 * symbol, derives US market status and schedules the next cycle. Failed
 * cycles (HTTP 429 / network) back off exponentially; success resets it.
 */
export class Poller {
  private quotes: Record<string, Quote> = {};
  private errors: PollError[] = [];
  private status: MarketStatus = 'closed';
  private updatedAt: number | null = null;
  private backoffLevel = 0;
  private fallbackStatusQuote: Quote | null = null;
  private timer: NodeJS.Timeout | null = null;
  private inFlight: Promise<void> | null = null;
  private rerun = false;
  private running = false;
  private readonly now: () => number;

  constructor(private readonly deps: PollerDeps) {
    this.now = deps.now ?? Date.now;
  }

  start(): void {
    this.running = true;
    void this.pollNow();
  }

  stop(): void {
    this.running = false;
    this.clearTimer();
  }

  get backoff(): number {
    return this.backoffLevel;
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

  /** Seed a freshly validated quote (e.g. right after `addSymbol`). */
  setQuote(symbol: string, quote: Quote): void {
    this.quotes[symbol] = quote;
    this.errors = this.errors.filter((e) => e.symbol !== symbol);
  }

  /** Run a cycle now. If one is in flight, another runs right after it. */
  pollNow(): Promise<void> {
    if (this.inFlight) {
      this.rerun = true;
      return this.inFlight;
    }
    this.clearTimer();
    this.inFlight = this.cycle()
      .catch((e: unknown) => console.error('Poll cycle failed:', e))
      .finally(() => {
        this.inFlight = null;
        if (this.rerun) {
          this.rerun = false;
          void this.pollNow();
        } else {
          this.schedule();
        }
      });
    return this.inFlight;
  }

  private async cycle(): Promise<void> {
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
    this.status = marketStatus(this.now(), statusQuote?.tradingPeriod ?? null);
    this.backoffLevel = failed ? this.backoffLevel + 1 : 0;
    if (!failed) this.updatedAt = this.now();
    this.deps.onUpdate(this.snapshot());
  }

  private schedule(): void {
    if (!this.running) return;
    this.clearTimer();
    this.timer = setTimeout(() => void this.pollNow(), pollIntervalMs(this.status, this.backoffLevel));
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
