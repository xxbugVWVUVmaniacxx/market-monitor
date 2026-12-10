import { describe, expect, it } from 'vitest';
import { parseChartResponse, parseRangeSeries } from '../src/shared/parse';
import { applyLiveTail, buildSectionViews, changeVs, computeRow } from '../src/shared/rows';
import type { Quote, RangeKey, RangeSeries } from '../src/shared/types';
import { loadFixture, rawFixture } from './helpers';

const HISTORY: RangeKey[] = ['5D', '1M', '6M', '1Y'];

/** The live quote as the 1D poll would deliver it at the time the range fixtures were captured. */
function liveFrom(name: string, symbol: string): Quote {
  return parseChartResponse(loadFixture(name), symbol);
}

describe('parseRangeSeries', () => {
  it.each(HISTORY.flatMap((r) => [['AAPL', r], ['BTC-USD', r]] as const))('%s %s: baseline = chartPreviousClose, lows/highs from bars', (symbol, range) => {
    const raw = rawFixture(`${symbol}-${range}.json`);
    const meta = raw.chart.result[0].meta;
    const q = raw.chart.result[0].indicators.quote[0] as { close: (number | null)[]; low: (number | null)[]; high: (number | null)[] };
    const s = parseRangeSeries(raw, symbol);
    expect(s.baseline).toBe(meta.chartPreviousClose);
    const nn = (a: (number | null)[]) => a.filter((x): x is number => x !== null);
    expect(s.low).toBe(Math.min(...nn(q.low), ...nn(q.close)));
    expect(s.high).toBe(Math.max(...nn(q.high), ...nn(q.close)));
    expect(s.points.length).toBe(Math.min(120, nn(q.close).length));
  });

  it('uses chartPreviousClose even where previousClose is absent (6M/1Y)', () => {
    const raw = rawFixture('AAPL-6M.json');
    expect('previousClose' in raw.chart.result[0].meta).toBe(false);
    expect(parseRangeSeries(raw, 'AAPL').baseline).toBe(290.55);
    expect(parseRangeSeries(loadFixture('AAPL-1Y.json'), 'AAPL').baseline).toBe(277.18);
    expect(parseRangeSeries(loadFixture('AAPL-1M.json'), 'AAPL').baseline).toBe(350.69);
    expect(parseRangeSeries(loadFixture('AAPL-5D.json'), 'AAPL').baseline).toBe(350.95);
  });

  it('bar lows/highs are wider than closes alone (coarse bars)', () => {
    const raw = rawFixture('AAPL-1Y.json');
    const closes = raw.chart.result[0].indicators.quote[0].close.filter((x): x is number => x !== null);
    const s = parseRangeSeries(raw, 'AAPL');
    expect(s.low!).toBeLessThan(Math.min(...closes));
    expect(s.high!).toBeGreaterThan(Math.max(...closes));
  });

  it('throws for the invalid symbol and for a missing baseline', () => {
    expect(() => parseRangeSeries(loadFixture('ZZZZNOTREAL.json'), 'ZZZZNOTREAL')).toThrow('Symbol not found');
    const raw = rawFixture('AAPL-1M.json');
    Reflect.deleteProperty(raw.chart.result[0].meta, 'chartPreviousClose');
    expect(() => parseRangeSeries(raw, 'AAPL')).toThrow('No chartPreviousClose');
  });

  it('downsamples long series to 120 points', () => {
    const raw = rawFixture('BTC-USD.json'); // 165 five-minute bars
    expect(parseRangeSeries(raw, 'BTC-USD').points.length).toBeLessThanOrEqual(120);
  });
});

describe('computeRow (range math)', () => {
  const aapl5dLive: Quote = { ...liveFrom('AAPL.json', 'AAPL'), price: 352.27, marketTime: 1796850001 * 1000, volume: 30576722 };

  it('1D: v0.1 values (previous close, day range), volume pertains', () => {
    const q = liveFrom('AAPL.json', 'AAPL');
    const r = computeRow('AAPL', '1D', q, undefined);
    expect(r).toMatchObject({ price: 345.87, baseline: 346.85, change: q.change, changePct: q.changePct, volume: 33524654, volumePertains: true, range: '1D' });
    expect(r.low).toBe(Math.min(q.dayLow!, q.price));
    expect(r.high).toBe(Math.max(q.dayHigh!, q.price));
    expect(r.series.length).toBe(q.sparkline.length);
  });

  it('change/pct vs chartPreviousClose of each range', () => {
    for (const [range, baseline] of [['5D', 350.95], ['1M', 350.69], ['6M', 290.55], ['1Y', 277.18]] as const) {
      const s = parseRangeSeries(loadFixture(`AAPL-${range}.json`), 'AAPL');
      const r = computeRow('AAPL', range, aapl5dLive, s);
      expect(r.baseline).toBe(baseline);
      expect(r.change).toBeCloseTo(352.27 - baseline, 10);
      expect(r.changePct).toBeCloseTo(((352.27 - baseline) / baseline) * 100, 10);
    }
  });

  it('low/high: bar extremes widened by the live price', () => {
    const s = parseRangeSeries(loadFixture('AAPL-5D.json'), 'AAPL');
    expect(computeRow('AAPL', '5D', aapl5dLive, s)).toMatchObject({ low: s.low, high: s.high });
    expect(computeRow('AAPL', '5D', { ...aapl5dLive, price: 400 }, s)).toMatchObject({ low: s.low, high: 400 });
    expect(computeRow('AAPL', '5D', { ...aapl5dLive, price: 300 }, s)).toMatchObject({ low: 300, high: s.high });
  });

  it('volume stays today\'s and is flagged as not pertaining outside 1D', () => {
    const s = parseRangeSeries(loadFixture('AAPL-1M.json'), 'AAPL');
    const r = computeRow('AAPL', '1M', aapl5dLive, s);
    expect(r.volume).toBe(30576722);
    expect(r.volumePertains).toBe(false);
  });

  it('missing series: price shown, range values pending; missing quote: nothing known', () => {
    expect(computeRow('AAPL', '6M', aapl5dLive, undefined)).toMatchObject({ price: 352.27, baseline: null, change: null, changePct: null, low: null, high: null, series: [] });
    const s = parseRangeSeries(loadFixture('AAPL-6M.json'), 'AAPL');
    expect(computeRow('AAPL', '6M', undefined, s)).toMatchObject({ price: null, baseline: 290.55, change: null, low: s.low, high: s.high });
    expect(computeRow('X', '1D', undefined, undefined)).toMatchObject({ price: null, name: 'X', change: null });
  });

  it('applies the live tail to non-1D series', () => {
    const s: RangeSeries = { baseline: 100, points: [{ t: 1000, c: 100 }, { t: 2000, c: 105 }], low: 99, high: 106 };
    const r = computeRow('AAPL', '1M', { ...aapl5dLive, price: 110, marketTime: 3000 }, s);
    expect(r.series).toEqual([{ t: 1000, c: 100 }, { t: 2000, c: 110 }]);
  });
});

describe('applyLiveTail', () => {
  const pts = [{ t: 1000, c: 1 }, { t: 2000, c: 2 }];
  it('replaces the last value when the live quote is newer', () => {
    expect(applyLiveTail(pts, 9, 2001)).toEqual([{ t: 1000, c: 1 }, { t: 2000, c: 9 }]);
  });
  it('leaves the series alone when the quote is not newer', () => {
    expect(applyLiveTail(pts, 9, 2000)).toEqual(pts);
    expect(applyLiveTail(pts, 9, 1500)).toEqual(pts);
    expect(applyLiveTail([], 9, 5000)).toEqual([]);
  });
  it('does not mutate the cached series', () => {
    const copy = structuredClone(pts);
    applyLiveTail(pts, 9, 9999);
    expect(pts).toEqual(copy);
  });
});

describe('changeVs', () => {
  it('handles nulls and a zero baseline', () => {
    expect(changeVs(null, 1)).toEqual({ change: null, changePct: null });
    expect(changeVs(1, null)).toEqual({ change: null, changePct: null });
    expect(changeVs(5, 0)).toEqual({ change: 5, changePct: 0 });
    expect(changeVs(110, 100)).toEqual({ change: 10, changePct: 10 });
  });
});

describe('buildSectionViews', () => {
  it('computes rows per section range; collapsed sections carry no rows; shared pairs share a series', () => {
    const live = { AAPL: liveFrom('AAPL.json', 'AAPL') };
    const series = parseRangeSeries(loadFixture('AAPL-5D.json'), 'AAPL');
    const asked: string[] = [];
    const views = buildSectionViews(
      {
        sections: [
          { id: 'a', name: 'A', range: '5D', collapsed: false, symbols: ['AAPL'] },
          { id: 'b', name: 'B', range: '1D', collapsed: false, symbols: ['AAPL'] },
          { id: 'c', name: 'C', range: '5D', collapsed: true, symbols: ['AAPL'] },
          { id: 'd', name: 'D', range: '5D', collapsed: false, symbols: ['AAPL'] },
        ],
      },
      live,
      (s, r) => {
        asked.push(`${s}|${r}`);
        return series;
      },
    );
    expect(views.map((v) => v.rows.length)).toEqual([1, 1, 0, 1]);
    expect(views[0].rows[0].baseline).toBe(350.95);
    expect(views[1].rows[0].baseline).toBe(346.85);
    expect(asked).toEqual(['AAPL|5D', 'AAPL|5D']);
  });
});
