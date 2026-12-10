import { describe, expect, it } from 'vitest';
import { DATA_CONFIG, RANGE_KEYS, isRangeKey, rangeMaxAgeMs, rangeQuery } from '../src/shared/ranges';
import { YAHOO_HEADERS, chartUrl } from '../src/shared/yahoo';

const MIN = 60_000;
const H = 60 * MIN;

describe('range config (brief 02 §3)', () => {
  it('maps each range to the coarsest readable interval', () => {
    expect(RANGE_KEYS.map((r) => rangeQuery(r))).toEqual([
      { range: '1d', interval: '5m' },
      { range: '5d', interval: '60m' },
      { range: '1mo', interval: '1d' },
      { range: '6mo', interval: '1wk' },
      { range: '1y', interval: '1wk' },
    ]);
  });
  it('builds chart URLs per range (1D unchanged from v0.1)', () => {
    expect(chartUrl('^GSPC')).toBe('https://query1.finance.yahoo.com/v8/finance/chart/%5EGSPC?range=1d&interval=5m&includePrePost=false');
    expect(chartUrl('BTC-USD', rangeQuery('1Y'))).toBe(
      'https://query1.finance.yahoo.com/v8/finance/chart/BTC-USD?range=1y&interval=1wk&includePrePost=false',
    );
    expect(chartUrl('AAPL', rangeQuery('5D'))).toContain('?range=5d&interval=60m&');
  });
  it('asks for gzip', () => {
    expect(YAHOO_HEADERS['Accept-Encoding']).toBe('gzip');
  });
  it('max-age schedule: 5D 60 min, 1M 6 h, 6M 24 h, 1Y 24 h; 1D has none', () => {
    expect(rangeMaxAgeMs('1D')).toBeNull();
    expect(rangeMaxAgeMs('5D')).toBe(60 * MIN);
    expect(rangeMaxAgeMs('1M')).toBe(6 * H);
    expect(rangeMaxAgeMs('6M')).toBe(24 * H);
    expect(rangeMaxAgeMs('1Y')).toBe(24 * H);
  });
  it('keeps the background cadences and limits in the same config object', () => {
    expect(DATA_CONFIG.backgroundPollMs).toEqual({ open: 2 * MIN, closed: 15 * MIN });
    expect(DATA_CONFIG.focusCatchUpMs).toBe(15_000);
    expect(DATA_CONFIG.maxSeriesPoints).toBe(120);
    expect(DATA_CONFIG.rangeCacheEvictMs).toBe(7 * 24 * H);
  });
  it('isRangeKey', () => {
    expect(RANGE_KEYS.every(isRangeKey)).toBe(true);
    expect(isRangeKey('1d')).toBe(false);
    expect(isRangeKey('2W')).toBe(false);
    expect(isRangeKey(5)).toBe(false);
  });
});
