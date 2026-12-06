import { normalizeSymbol } from './symbols';
import type { Settings, WindowPosition } from './types';

export const MIN_OPACITY = 0.4;
export const MAX_OPACITY = 1;
export const MAX_SYMBOLS = 50;

export function defaultSettings(): Settings {
  return {
    version: 1,
    symbols: [],
    compact: false,
    opacity: 0.95,
    launchAtLogin: false,
    bounds: null,
  };
}

export function clampOpacity(value: unknown, fallback = 0.95): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_OPACITY, Math.max(MIN_OPACITY, value));
}

function validateBounds(v: unknown): WindowPosition | null {
  if (typeof v !== 'object' || v === null) return null;
  const { x, y } = v as Record<string, unknown>;
  if (typeof x !== 'number' || typeof y !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.round(x), y: Math.round(y) };
}

function validateSymbols(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    const s = normalizeSymbol(item);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= MAX_SYMBOLS) break;
  }
  return out;
}

/** Pure: fills defaults, clamps values, drops invalid entries. Never throws. */
export function validateSettings(input: unknown): Settings {
  const d = defaultSettings();
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return d;
  const raw = input as Record<string, unknown>;
  return {
    version: 1,
    symbols: validateSymbols(raw.symbols),
    compact: typeof raw.compact === 'boolean' ? raw.compact : d.compact,
    opacity: clampOpacity(raw.opacity, d.opacity),
    launchAtLogin: typeof raw.launchAtLogin === 'boolean' ? raw.launchAtLogin : d.launchAtLogin,
    bounds: validateBounds(raw.bounds),
  };
}
