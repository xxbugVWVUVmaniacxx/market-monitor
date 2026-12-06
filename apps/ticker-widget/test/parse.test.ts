import { describe, expect, it } from 'vitest';
import { DataError, SymbolNotFoundError } from '../src/shared/errors';
import { parseChartResponse } from '../src/shared/parse';
import { drop, loadFixture, rawFixture } from './helpers';

describe('parseChartResponse', () => {
  it.each([
    ['AAPL.json', 'AAPL', 'Apple Inc.', 'America/New_York'],
    ['SPY.json', 'SPY', 'State Street SPDR S&P 500 ETF T', 'America/New_York'],
    ['GSPC.json', '^GSPC', 'S&P 500', 'America/New_York'],
    ['BTC-USD.json', 'BTC-USD', 'Bitcoin USD', 'UTC'],
  ])('parses %s', (file, symbol, name, tz) => {
    const raw = rawFixture(file);
    const meta = raw.chart.result[0].meta;
    const q = parseChartResponse(raw, symbol);

    expect(q.symbol).toBe(symbol);
    expect(q.name).toBe(name);
    expect(q.currency).toBe('USD');
    expect(q.price).toBe(meta.regularMarketPrice);
    expect(q.previousClose).toBe(meta.previousClose);
    expect(q.change).toBeCloseTo(meta.regularMarketPrice - meta.previousClose, 10);
    expect(q.changePct).toBeCloseTo(((meta.regularMarketPrice - meta.previousClose) / meta.previousClose) * 100, 10);
    expect(q.dayHigh).toBe(meta.regularMarketDayHigh);
    expect(q.dayLow).toBe(meta.regularMarketDayLow);
    expect(q.volume).toBe(meta.regularMarketVolume);
    expect(q.marketTime).toBe(meta.regularMarketTime * 1000);
    expect(q.exchangeTimezone).toBe(tz);
    expect(q.tradingPeriod?.regular).toEqual({
      start: meta.currentTradingPeriod.regular.start,
      end: meta.currentTradingPeriod.regular.end,
    });
    expect(q.sparkline.length).toBe(raw.chart.result[0].timestamp.length);
    expect(q.sparkline[0]).toEqual({
      t: raw.chart.result[0].timestamp[0] * 1000,
      c: raw.chart.result[0].indicators.quote[0].close[0],
    });
  });

  it('computes change and percent from previous close', () => {
    const q = parseChartResponse(loadFixture('AAPL.json'), 'AAPL');
    expect(q.change).toBeCloseTo(345.87 - 346.85, 10);
    expect(q.changePct).toBeCloseTo(-0.28254, 4);
  });

  it('throws SymbolNotFoundError for the invalid-symbol fixture', () => {
    expect(() => parseChartResponse(loadFixture('ZZZZNOTREAL.json'), 'ZZZZNOTREAL')).toThrow(SymbolNotFoundError);
    try {
      parseChartResponse(loadFixture('ZZZZNOTREAL.json'), 'ZZZZNOTREAL');
    } catch (e) {
      expect((e as SymbolNotFoundError).symbol).toBe('ZZZZNOTREAL');
    }
  });

  it('throws SymbolNotFoundError for an empty result', () => {
    expect(() => parseChartResponse({ chart: { result: [], error: null } }, 'X')).toThrow(SymbolNotFoundError);
    expect(() => parseChartResponse({ chart: { result: null, error: null } }, 'X')).toThrow(SymbolNotFoundError);
  });

  it('drops null closes from the sparkline', () => {
    const raw = rawFixture('AAPL.json');
    const closes = raw.chart.result[0].indicators.quote[0].close;
    const total = closes.length;
    closes[0] = null;
    closes[5] = null;
    closes[total - 1] = null;
    const q = parseChartResponse(raw, 'AAPL');
    expect(q.sparkline.length).toBe(total - 3);
    expect(q.sparkline.every((p) => typeof p.c === 'number')).toBe(true);
  });

  it('handles all-null closes and a missing indicators block', () => {
    const raw = rawFixture('AAPL.json');
    const closes = raw.chart.result[0].indicators.quote[0].close;
    closes.fill(null);
    expect(parseChartResponse(raw, 'AAPL').sparkline).toEqual([]);
    drop(raw.chart.result[0], 'indicators');
    expect(parseChartResponse(raw, 'AAPL').sparkline).toEqual([]);
  });

  it('falls back to chartPreviousClose and to the symbol for the name', () => {
    const raw = rawFixture('AAPL.json');
    const meta = raw.chart.result[0].meta;
    drop(meta, 'previousClose');
    meta.chartPreviousClose = 340;
    drop(meta, 'shortName');
    const q = parseChartResponse(raw, 'AAPL');
    expect(q.previousClose).toBe(340);
    expect(q.change).toBeCloseTo(5.87, 10);
    expect(q.name).toBe('AAPL');
  });

  it('maps missing day range / volume / trading period to null', () => {
    const raw = rawFixture('AAPL.json');
    const meta = raw.chart.result[0].meta;
    drop(meta, 'regularMarketDayHigh');
    drop(meta, 'regularMarketDayLow');
    drop(meta, 'regularMarketVolume');
    drop(meta, 'currentTradingPeriod');
    const q = parseChartResponse(raw, 'AAPL');
    expect(q.dayHigh).toBeNull();
    expect(q.dayLow).toBeNull();
    expect(q.volume).toBeNull();
    expect(q.tradingPeriod).toBeNull();
  });

  it('throws DataError for a missing price', () => {
    const raw = rawFixture('AAPL.json');
    drop(raw.chart.result[0].meta, 'regularMarketPrice');
    expect(() => parseChartResponse(raw, 'AAPL')).toThrow(DataError);
  });

  it('throws DataError for malformed input', () => {
    expect(() => parseChartResponse(null)).toThrow(DataError);
    expect(() => parseChartResponse('nope')).toThrow(DataError);
    expect(() => parseChartResponse({ chart: { result: [{}] } })).toThrow(DataError);
  });
});
