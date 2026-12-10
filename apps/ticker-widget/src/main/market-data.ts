import type { Quote, RangeKey, RangeSeries } from '../shared/types';
import { DataUsage } from '../shared/usage';
import type { UsageKind } from '../shared/usage';
import { fetchQuote, fetchRangeSeries } from './yahoo-client';
import type { FetchLike } from './yahoo-client';

/** What the controller needs from the network (kept structural so tests can fake it). */
export interface MarketDataSource {
  fetchQuote(symbol: string): Promise<Quote>;
  fetchSeries(symbol: string, range: RangeKey): Promise<RangeSeries>;
}

/**
 * The single path every market-data request takes: counts requests started
 * and bytes received per type (live 1D vs range history) for the session.
 */
export class MarketData implements MarketDataSource {
  readonly usage = new DataUsage();
  readonly requests: Record<UsageKind, number> = { live: 0, range: 0 };

  constructor(private readonly fetchImpl: FetchLike = fetch) {}

  fetchQuote(symbol: string): Promise<Quote> {
    this.requests.live++;
    return fetchQuote(symbol, this.fetchImpl, (b, exact) => this.usage.add('live', b, exact));
  }

  fetchSeries(symbol: string, range: RangeKey): Promise<RangeSeries> {
    this.requests.range++;
    return fetchRangeSeries(symbol, range, this.fetchImpl, (b, exact) => this.usage.add('range', b, exact));
  }
}
