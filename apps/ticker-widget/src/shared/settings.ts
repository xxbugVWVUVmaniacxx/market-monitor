import { isRangeKey } from './ranges';
import { normalizeSymbol } from './symbols';
import type { Section, Settings, WindowPosition } from './types';

export const MIN_OPACITY = 0.4;
export const MAX_OPACITY = 1;
export const MAX_SECTIONS = 20;
export const MAX_SYMBOLS_PER_SECTION = 50;
export const MAX_DISTINCT_SYMBOLS = 100;
export const MAX_SECTION_NAME_LENGTH = 30;
/** Name of the section a fresh install starts with (and v1 watchlists migrate into). */
export const DEFAULT_SECTION_NAME = 'Watchlist';
/** Name for a section whose name is missing or invalid. */
export const UNTITLED_SECTION_NAME = 'Untitled';

export type IdFactory = () => string;

/** Stable random section id. */
export const randomId: IdFactory = () => globalThis.crypto.randomUUID();

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function isSectionId(v: unknown): v is string {
  return typeof v === 'string' && ID_RE.test(v);
}

/** Trimmed name of 1–30 characters, or null when empty / not a string. Longer names are cut to 30. */
export function cleanSectionName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.trim().slice(0, MAX_SECTION_NAME_LENGTH).trim();
  return s.length > 0 ? s : null;
}

export function newSection(id: string, name: string = UNTITLED_SECTION_NAME): Section {
  return { id, name, range: '1D', collapsed: false, symbols: [] };
}

export function defaultSettings(newId: IdFactory = randomId): Settings {
  return {
    version: 2,
    sections: [newSection(newId(), DEFAULT_SECTION_NAME)],
    compact: false,
    opacity: 0.95,
    launchAtLogin: false,
    backgroundUpdates: false,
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

/**
 * Normalize a symbol list: unique within the list, at most 50, and never
 * pushing the number of distinct symbols across sections (`seen`) past 100.
 */
function validateSymbols(v: unknown, seen: Set<string>): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const item of v) {
    if (out.length >= MAX_SYMBOLS_PER_SECTION) break;
    const s = normalizeSymbol(item);
    if (!s || out.includes(s)) continue;
    if (!seen.has(s) && seen.size >= MAX_DISTINCT_SYMBOLS) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function validateSections(v: unknown[], newId: IdFactory): Section[] {
  const out: Section[] = [];
  const ids = new Set<string>();
  const seen = new Set<string>();
  for (const item of v) {
    if (out.length >= MAX_SECTIONS) break;
    if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    let id = isSectionId(raw.id) && !ids.has(raw.id) ? raw.id : newId();
    while (ids.has(id)) id = newId();
    ids.add(id);
    out.push({
      id,
      name: cleanSectionName(raw.name) ?? UNTITLED_SECTION_NAME,
      range: isRangeKey(raw.range) ? raw.range : '1D',
      collapsed: typeof raw.collapsed === 'boolean' ? raw.collapsed : false,
      symbols: validateSymbols(raw.symbols, seen),
    });
  }
  return out;
}

/**
 * Pure: fills defaults, clamps values, drops invalid entries, never throws.
 * Migrates v1 (`symbols: string[]`) to v2: the symbols become one section
 * named `Watchlist` with range 1D. `newId` makes ids for sections that lack one.
 */
export function validateSettings(input: unknown, newId: IdFactory = randomId): Settings {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return defaultSettings(newId);
  const raw = input as Record<string, unknown>;
  let sections: Section[];
  if (Array.isArray(raw.sections)) {
    sections = validateSections(raw.sections, newId);
  } else if (raw.symbols !== undefined) {
    // v1 -> v2
    sections = [{ ...newSection(newId(), DEFAULT_SECTION_NAME), symbols: validateSymbols(raw.symbols, new Set()) }];
  } else {
    sections = defaultSettings(newId).sections;
  }
  return {
    version: 2,
    sections,
    compact: typeof raw.compact === 'boolean' ? raw.compact : false,
    opacity: clampOpacity(raw.opacity, 0.95),
    launchAtLogin: typeof raw.launchAtLogin === 'boolean' ? raw.launchAtLogin : false,
    backgroundUpdates: typeof raw.backgroundUpdates === 'boolean' ? raw.backgroundUpdates : false,
    bounds: validateBounds(raw.bounds),
  };
}

/** Distinct symbols across all sections, in first-appearance order. */
export function allSymbols(settings: Pick<Settings, 'sections'>): string[] {
  const out = new Set<string>();
  for (const s of settings.sections) for (const sym of s.symbols) out.add(sym);
  return [...out];
}
