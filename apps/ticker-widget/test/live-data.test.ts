/**
 * Focus gate end to end (brief 02 §3, §6): LiveData with the real Poller and
 * RangeFetcher, a fake data source and temp cache files.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveData } from '../src/main/live-data';
import type { MarketDataSource } from '../src/main/market-data';
import { parseChartResponse, parseRangeSeries } from '../src/shared/parse';
import { defaultSettings } from '../src/shared/settings';
import type { Quote, RangeKey, Settings } from '../src/shared/types';
import { loadFixture } from './helpers';

const AAPL = parseChartResponse(loadFixture('AAPL.json'), 'AAPL');
const BTC = parseChartResponse(loadFixture('BTC-USD.json'), 'BTC-USD');
const TP = AAPL.tradingPeriod!;
const OPEN_TIME = (TP.regular.start + 600) * 1000;
const MIN = 60_000;

function fakeData() {
  const calls = { live: [] as string[], range: [] as string[] };
  const data: MarketDataSource = {
    fetchQuote: (s: string): Promise<Quote> => {
      calls.live.push(s);
      return Promise.resolve(s === 'BTC-USD' ? BTC : AAPL);
    },
    fetchSeries: (s: string, r: RangeKey) => {
      calls.range.push(`${s}|${r}`);
      return Promise.resolve(parseRangeSeries(loadFixture(`${s === 'BTC-USD' ? 'BTC-USD' : 'AAPL'}-${r}.json`), s));
    },
  };
  return { data, calls, total: () => calls.live.length + calls.range.length };
}

let dir = '';
let instances: LiveData[] = [];

function make(settings: Settings, focused = false, data = fakeData()) {
  const live = new LiveData({
    data: data.data,
    getSettings: () => settings,
    onChange: () => undefined,
    focused,
    liveCacheFile: path.join(dir, 'live-cache.json'),
    rangeCacheFile: path.join(dir, 'range-cache.json'),
  });
  instances.push(live);
  return { live, ...data };
}

function tech(extra: Partial<Settings> = {}, collapsed = false): Settings {
  return {
    ...defaultSettings(),
    ...extra,
    sections: [
      { id: 'tech', name: 'Tech', range: '5D', collapsed, symbols: ['AAPL'] },
      { id: 'macro', name: 'Macro', range: '1D', collapsed: false, symbols: ['BTC-USD'] },
    ],
  };
}

const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers({ now: OPEN_TIME });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticker-live-'));
  instances = [];
});
afterEach(() => {
  for (const i of instances) i.stop();
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('focus gate (background updates off)', () => {
  it('makes no request of any kind while unfocused (live, range, resume from sleep)', async () => {
    const t = make(tech());
    t.live.start();
    t.live.applyGate({ hidden: false }); // shown, but not focused
    await flush();
    await vi.advanceTimersByTimeAsync(30 * MIN);
    t.live.onResume();
    await t.live.ensureRanges();
    await flush();
    expect(t.calls).toEqual({ live: [], range: [] });
    expect(t.live.gate.mode).toBe('paused');
  });

  it('fetches immediately on focus (live + needed range), then on the 15 s cadence', async () => {
    const t = make(tech());
    t.live.start();
    t.live.applyGate({ hidden: false, focused: true });
    await flush();
    expect(t.calls.live).toEqual(['AAPL', 'BTC-USD']);
    expect(t.calls.range).toEqual(['AAPL|5D']);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(t.calls.live).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.calls.live).toHaveLength(4);
    expect(t.calls.range).toHaveLength(1); // never on the live cadence
  });

  it('stops timers on blur and resumes on focus without a catch-up under 15 s', async () => {
    const t = make(tech());
    t.live.start();
    t.live.applyGate({ hidden: false, focused: true });
    await flush();
    expect(t.calls.live).toHaveLength(2);
    t.live.applyGate({ focused: false });
    expect(t.live.poller.pending).toBe(false);
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(t.calls.live).toHaveLength(2);
  });

  it('skips the catch-up fetch when the last successful poll is under 15 s old', async () => {
    const t = make(tech());
    t.live.start();
    t.live.applyGate({ hidden: false, focused: true });
    await flush();
    await vi.advanceTimersByTimeAsync(5_000);
    t.live.applyGate({ focused: false });
    t.live.applyGate({ focused: true });
    await flush();
    expect(t.calls.live).toHaveLength(2); // no catch-up
    await vi.advanceTimersByTimeAsync(10_000); // due 15 s after the last poll
    expect(t.calls.live).toHaveLength(4);
  });

  it('lets an in-flight cycle finish on blur but starts nothing new', async () => {
    let release: () => void = () => undefined;
    const data = fakeData();
    const slow: MarketDataSource = {
      ...data.data,
      fetchQuote: (s) => new Promise((resolve) => {
        data.calls.live.push(s);
        release = () => resolve(AAPL);
      }),
    };
    const t = make({ ...tech(), sections: [{ id: 'a', name: 'A', range: '1D', collapsed: false, symbols: ['AAPL'] }] }, false, { ...data, data: slow });
    t.live.start();
    t.live.applyGate({ hidden: false, focused: true });
    await flush();
    t.live.applyGate({ focused: false });
    release();
    await flush();
    expect(t.live.poller.lastSuccessAt).toBe(OPEN_TIME);
    await vi.advanceTimersByTimeAsync(10 * MIN);
    expect(t.calls.live).toEqual(['AAPL']);
  });

  it('resume from sleep fetches only when focused', async () => {
    const t = make(tech(), true);
    t.live.start();
    await flush();
    const before = t.calls.live.length;
    t.live.onResume();
    await flush();
    expect(t.calls.live.length).toBe(before + 2);
  });
});

describe('background updates', () => {
  it('polls every 2 min while open when visible and unfocused; nothing when hidden or covered', async () => {
    const t = make(tech({ backgroundUpdates: true }));
    t.live.start();
    t.live.applyGate({ hidden: false, focused: true });
    await flush();
    expect(t.calls.live).toHaveLength(2);
    t.live.applyGate({ focused: false });
    expect(t.live.gate.mode).toBe('background');
    expect(t.live.info().backgroundEveryMs).toBe(2 * MIN);
    await vi.advanceTimersByTimeAsync(2 * MIN - 1_000);
    expect(t.calls.live).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.calls.live).toHaveLength(4);
    t.live.applyGate({ occluded: true });
    await vi.advanceTimersByTimeAsync(30 * MIN);
    expect(t.calls.live).toHaveLength(4);
    t.live.applyGate({ occluded: false, hidden: true });
    await vi.advanceTimersByTimeAsync(30 * MIN);
    expect(t.calls.live).toHaveLength(4);
    expect(t.calls.range).toEqual(['AAPL|5D']);
  });

  it('polls every 15 min when the market is closed', async () => {
    vi.setSystemTime((TP.post.end + 3600) * 1000);
    const t = make(tech({ backgroundUpdates: true }));
    t.live.start();
    t.live.applyGate({ hidden: false, focused: true });
    await flush();
    t.live.applyGate({ focused: false });
    expect(t.live.info().backgroundEveryMs).toBe(15 * MIN);
    await vi.advanceTimersByTimeAsync(15 * MIN - 1_000);
    expect(t.calls.live).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(t.calls.live).toHaveLength(4);
  });
});

describe('caches across restarts', () => {
  it('persists the live snapshot and restores it on startup without fetching', async () => {
    const first = make(tech(), true);
    first.live.start();
    await flush();
    first.live.stop();
    vi.setSystemTime(OPEN_TIME + 3 * MIN);
    const second = make(tech());
    second.live.start();
    await flush();
    expect(second.total()).toBe(0);
    expect(second.live.info().updatedAt).toBe(OPEN_TIME);
    const rows = second.live.sectionViews().flatMap((s) => s.rows);
    expect(rows.find((r) => r.symbol === 'AAPL')?.price).toBe(AAPL.price);
    expect(rows.find((r) => r.symbol === 'AAPL')?.baseline).toBe(350.95); // 5D from the range cache
  });

  it('never refetches a range series within its max age, also after a restart', async () => {
    const first = make(tech(), true);
    first.live.start();
    await flush();
    expect(first.calls.range).toEqual(['AAPL|5D']);
    await vi.advanceTimersByTimeAsync(30 * MIN); // many live polls
    expect(first.calls.range).toEqual(['AAPL|5D']);
    first.live.stop();

    const second = make(tech(), true);
    second.live.start();
    await flush();
    expect(second.calls.range).toEqual([]);
    expect(second.calls.live.length).toBeGreaterThan(0);
    await vi.advanceTimersByTimeAsync(29 * MIN);
    expect(second.calls.range).toEqual([]);
    await vi.advanceTimersByTimeAsync(2 * MIN); // past 60 min since the first fetch
    expect(second.calls.range).toEqual(['AAPL|5D']);
  });

  it('fetches nothing extra for collapsed sections, and the pair once it is expanded', async () => {
    const settings = tech({}, true);
    const t = make(settings, true);
    t.live.start();
    await flush();
    expect(t.calls.range).toEqual([]);
    settings.sections[0] = { ...settings.sections[0], collapsed: false };
    await t.live.ensureRanges();
    expect(t.calls.range).toEqual(['AAPL|5D']);
  });

  it('shares one series between sections with the same (symbol, range)', async () => {
    const settings = tech();
    settings.sections.push({ id: 'x', name: 'X', range: '5D', collapsed: false, symbols: ['AAPL'] });
    const t = make(settings, true);
    t.live.start();
    await flush();
    expect(t.calls.range).toEqual(['AAPL|5D']);
  });

  it('discards corrupt cache files silently', async () => {
    fs.writeFileSync(path.join(dir, 'live-cache.json'), '{ nope');
    fs.writeFileSync(path.join(dir, 'range-cache.json'), '{"version":1,"entries":[{"symbol":42}]}');
    const t = make(tech());
    expect(t.live.info().updatedAt).toBeNull();
    expect(t.live.sectionViews()[0].rows[0].price).toBeNull();
    t.live.applyGate({ hidden: false, focused: true });
    await flush();
    expect(t.calls.range).toEqual(['AAPL|5D']);
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'range-cache.json'), 'utf8'))).toMatchObject({ version: 1, entries: [{ symbol: 'AAPL', range: '5D' }] });
  });
});

describe('market badge while unfocused', () => {
  it('is recomputed from the cached trading period every 15 s, without network', async () => {
    const first = make(tech(), true);
    first.live.start();
    await flush();
    first.live.stop();

    vi.setSystemTime((TP.regular.end - 10) * 1000);
    const t = make(tech());
    t.live.start();
    expect(t.live.info().status).toBe('open');
    await vi.advanceTimersByTimeAsync(15_000);
    expect(t.live.info().status).toBe('after');
    expect(t.total()).toBe(0);
  });
});
