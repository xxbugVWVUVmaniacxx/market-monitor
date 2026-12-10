/**
 * Fetch gate (brief 02 §3): market data is fetched only while the widget
 * window is focused, or, with the opt-in background setting, slowly while it
 * is visible but unfocused. Hidden, minimized or fully covered windows fetch
 * nothing. Pure state, no Electron imports.
 */
import { pollIntervalMs } from './market';
import { DATA_CONFIG } from './ranges';
import type { GateMode, MarketStatus } from './types';

export interface GateInputs {
  /** BrowserWindow focus/blur (the single source of truth for "focused"). */
  focused: boolean;
  /** Hidden to tray or minimized (BrowserWindow state). */
  hidden: boolean;
  /** Fully covered by other windows (renderer `document.visibilityState`, best effort). */
  occluded: boolean;
  /** Settings: "Keep updating in background". */
  backgroundUpdates: boolean;
}

export const INITIAL_GATE: GateInputs = { focused: false, hidden: true, occluded: false, backgroundUpdates: false };

export function gateMode(i: GateInputs): GateMode {
  if (i.focused) return 'foreground';
  if (i.backgroundUpdates && !i.hidden && !i.occluded) return 'background';
  return 'paused';
}

/** Background poll interval for a market status (2 min open, 15 min otherwise). */
export function backgroundIntervalMs(status: MarketStatus): number {
  return status === 'open' ? DATA_CONFIG.backgroundPollMs.open : DATA_CONFIG.backgroundPollMs.closed;
}

/**
 * Delay until the next live poll, or null when nothing may be fetched.
 * Foreground: the v0.1 cadence (15 s open / 5 min otherwise, with backoff).
 * Background: 2 min open / 15 min otherwise, never faster than the backoff.
 */
export function liveIntervalMs(mode: GateMode, status: MarketStatus, backoffLevel: number): number | null {
  if (mode === 'paused') return null;
  const normal = pollIntervalMs(status, backoffLevel);
  return mode === 'foreground' ? normal : Math.max(backgroundIntervalMs(status), normal);
}

/** On focus, fetch at once unless the last successful live poll is under 15 s old. */
export function needsCatchUp(lastSuccessAt: number | null, now: number): boolean {
  if (lastSuccessAt === null) return true;
  const age = now - lastSuccessAt;
  return age < 0 || age >= DATA_CONFIG.focusCatchUpMs;
}

export class FetchGate {
  private current: GateInputs;

  constructor(initial: Partial<GateInputs> = {}) {
    this.current = { ...INITIAL_GATE, ...initial };
  }

  get inputs(): Readonly<GateInputs> {
    return this.current;
  }

  get mode(): GateMode {
    return gateMode(this.current);
  }

  /** May anything be fetched right now (live or range)? */
  get open(): boolean {
    return this.mode !== 'paused';
  }

  /** Apply a change; returns the previous and next mode so callers can reschedule. */
  set(patch: Partial<GateInputs>): { prev: GateMode; next: GateMode; gainedFocus: boolean } {
    const prev = this.mode;
    const wasFocused = this.current.focused;
    this.current = { ...this.current, ...patch };
    return { prev, next: this.mode, gainedFocus: !wasFocused && this.current.focused };
  }
}
