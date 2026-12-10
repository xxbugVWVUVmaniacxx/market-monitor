import { describe, expect, it } from 'vitest';
import { FetchGate, gateMode, liveIntervalMs, needsCatchUp } from '../src/shared/fetch-gate';
import type { GateInputs } from '../src/shared/fetch-gate';
import { defaultSettings, validateSettings } from '../src/shared/settings';
import type { GateMode, MarketStatus } from '../src/shared/types';

const MIN = 60_000;
const S = 1000;

type Row = [label: string, inputs: GateInputs, mode: GateMode, open: number | null, closed: number | null];

const g = (focused: boolean, hidden: boolean, occluded: boolean, backgroundUpdates: boolean): GateInputs => ({
  focused,
  hidden,
  occluded,
  backgroundUpdates,
});

// prettier-ignore
const TABLE: Row[] = [
  ['focused',                                   g(true,  false, false, false), 'foreground', 15 * S,  5 * MIN],
  ['focused, background on',                    g(true,  false, false, true),  'foreground', 15 * S,  5 * MIN],
  ['unfocused, background off',                 g(false, false, false, false), 'paused',     null,    null],
  ['unfocused, background on, visible',         g(false, false, false, true),  'background', 2 * MIN, 15 * MIN],
  ['hidden or minimized, background on',        g(false, true,  false, true),  'paused',     null,    null],
  ['hidden or minimized, background off',       g(false, true,  false, false), 'paused',     null,    null],
  ['fully covered, background on',              g(false, false, true,  true),  'paused',     null,    null],
  ['fully covered, background off',             g(false, false, true,  false), 'paused',     null,    null],
];

describe('fetch gate states', () => {
  it.each(TABLE)('%s', (_label, inputs, mode, open, closed) => {
    expect(gateMode(inputs)).toBe(mode);
    expect(liveIntervalMs(mode, 'open', 0)).toBe(open);
    expect(liveIntervalMs(mode, 'closed', 0)).toBe(closed);
    for (const st of ['pre', 'after'] as MarketStatus[]) expect(liveIntervalMs(mode, st, 0)).toBe(closed);
  });

  it('background never polls faster than the backoff', () => {
    expect(liveIntervalMs('background', 'open', 6)).toBe(5 * MIN);
    expect(liveIntervalMs('background', 'closed', 6)).toBe(15 * MIN);
    expect(liveIntervalMs('foreground', 'open', 2)).toBe(30 * S);
  });

  it('switching states reports the mode change and focus gain', () => {
    const gate = new FetchGate({ hidden: false });
    expect(gate.mode).toBe('paused');
    expect(gate.set({ focused: true })).toEqual({ prev: 'paused', next: 'foreground', gainedFocus: true });
    expect(gate.set({ backgroundUpdates: true })).toEqual({ prev: 'foreground', next: 'foreground', gainedFocus: false });
    expect(gate.set({ focused: false })).toEqual({ prev: 'foreground', next: 'background', gainedFocus: false });
    expect(gate.set({ hidden: true })).toEqual({ prev: 'background', next: 'paused', gainedFocus: false });
    expect(gate.open).toBe(false);
    expect(gate.set({ hidden: false, occluded: true }).next).toBe('paused');
    expect(gate.set({ occluded: false }).next).toBe('background');
  });

  it('starts closed: no focus, window not shown yet', () => {
    expect(new FetchGate().mode).toBe('paused');
    expect(new FetchGate({ focused: true }).mode).toBe('foreground');
  });
});

describe('needsCatchUp', () => {
  const now = 1_800_000_000_000;
  it('fetches on focus unless the last successful poll is under 15 s old', () => {
    expect(needsCatchUp(null, now)).toBe(true);
    expect(needsCatchUp(now - 14_999, now)).toBe(false);
    expect(needsCatchUp(now - 15_000, now)).toBe(true);
    expect(needsCatchUp(now + 5_000, now)).toBe(true); // clock went back
  });
});

describe('backgroundUpdates setting', () => {
  it('defaults to false, also when migrating v1 settings', () => {
    expect(defaultSettings().backgroundUpdates).toBe(false);
    expect(validateSettings({ version: 1, symbols: ['AAPL'] }).backgroundUpdates).toBe(false);
  });
});
