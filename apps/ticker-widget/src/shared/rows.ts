/**
 * Per-row values for a section's range (brief 02 §3). Pure; main computes
 * these and pushes them to the renderer, which only draws.
 */
import { downsample } from './downsample';
import type { Quote, RangeKey, RangeSeries, RowData, SectionView, Settings, SparkPoint } from './types';

/**
 * Live tail: if the live quote is newer than the series' last point, that
 * point's value becomes the live price (for daily/weekly bars the last bar is
 * the current day/week), so the line's end moves with every poll.
 */
export function applyLiveTail(points: readonly SparkPoint[], price: number, priceTime: number): SparkPoint[] {
  if (points.length === 0) return [];
  const last = points[points.length - 1];
  if (!(priceTime > last.t)) return [...points];
  return [...points.slice(0, -1), { t: last.t, c: price }];
}

function minOrNull(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

function maxOrNull(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

/** Change and percent of `price` against `baseline` (null if either is missing). */
export function changeVs(price: number | null, baseline: number | null): { change: number | null; changePct: number | null } {
  if (price === null || baseline === null) return { change: null, changePct: null };
  const change = price - baseline;
  return { change, changePct: baseline === 0 ? 0 : (change / baseline) * 100 };
}

/**
 * One row for `range`.
 * - 1D: everything from the live quote (v0.1 behavior): baseline is the
 *   previous close, low/high the day's range.
 * - Other ranges: baseline is the range response's `chartPreviousClose`,
 *   low/high the bars' extremes, both widened by the live price; the series
 *   gets the live tail. Volume is always today's and flagged as not
 *   pertaining outside 1D.
 */
export function computeRow(symbol: string, range: RangeKey, quote: Quote | undefined, series: RangeSeries | undefined): RowData {
  const price = quote?.price ?? null;
  const base = {
    symbol,
    name: quote?.name ?? symbol,
    currency: quote?.currency ?? 'USD',
    price,
    range,
    volume: quote?.volume ?? null,
    volumePertains: range === '1D',
  };
  if (range === '1D') {
    if (!quote) return { ...base, series: [], baseline: null, change: null, changePct: null, low: null, high: null };
    return {
      ...base,
      series: downsample(quote.sparkline),
      baseline: quote.previousClose,
      change: quote.change,
      changePct: quote.changePct,
      low: quote.dayLow === null ? null : Math.min(quote.dayLow, quote.price),
      high: quote.dayHigh === null ? null : Math.max(quote.dayHigh, quote.price),
    };
  }
  if (!series) return { ...base, series: [], baseline: null, change: null, changePct: null, low: null, high: null };
  const points = quote ? applyLiveTail(series.points, quote.price, quote.marketTime) : [...series.points];
  return {
    ...base,
    series: downsample(points),
    baseline: series.baseline,
    ...changeVs(price, series.baseline),
    low: minOrNull(series.low, price),
    high: maxOrNull(series.high, price),
  };
}

/** Sections with their rows computed for each section's range (collapsed sections carry no rows). */
export function buildSectionViews(
  settings: Pick<Settings, 'sections'>,
  quotes: Readonly<Record<string, Quote>>,
  seriesFor: (symbol: string, range: RangeKey) => RangeSeries | undefined,
): SectionView[] {
  return settings.sections.map((sec) => ({
    id: sec.id,
    name: sec.name,
    range: sec.range,
    collapsed: sec.collapsed,
    rows: sec.collapsed
      ? []
      : sec.symbols.map((sym) => computeRow(sym, sec.range, quotes[sym], sec.range === '1D' ? undefined : seriesFor(sym, sec.range))),
  }));
}
