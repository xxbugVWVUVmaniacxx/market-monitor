/**
 * Section operations as pure reducers over Settings. Each returns a new
 * Settings object (`ok: true`) or the reason it refused (`ok: false`); the
 * input is never mutated.
 */
import { isPermutation, moveBefore } from './list';
import {
  MAX_DISTINCT_SYMBOLS,
  MAX_SECTIONS,
  MAX_SYMBOLS_PER_SECTION,
  allSymbols,
  cleanSectionName,
  newSection,
} from './settings';
import type { RangeKey, Section, Settings } from './types';

export type SectionError = 'no-section' | 'duplicate' | 'limit' | 'invalid' | 'not-found';

export type OpResult = { ok: true; settings: Settings } | { ok: false; error: SectionError };

const fail = (error: SectionError): OpResult => ({ ok: false, error });

function findSection(s: Settings, id: string): Section | undefined {
  return s.sections.find((x) => x.id === id);
}

function patchSection(s: Settings, id: string, patch: (sec: Section) => Section): OpResult {
  if (!findSection(s, id)) return fail('no-section');
  return { ok: true, settings: { ...s, sections: s.sections.map((x) => (x.id === id ? patch(x) : x)) } };
}

/** New empty `Untitled` section (range 1D) at the top. */
export function createSection(s: Settings, id: string): OpResult {
  if (s.sections.length >= MAX_SECTIONS) return fail('limit');
  if (findSection(s, id)) return fail('invalid');
  return { ok: true, settings: { ...s, sections: [newSection(id), ...s.sections] } };
}

/** Rename; an empty or whitespace name keeps the previous name. */
export function renameSection(s: Settings, id: string, name: unknown): OpResult {
  const clean = cleanSectionName(name);
  return patchSection(s, id, (sec) => (clean === null ? sec : { ...sec, name: clean }));
}

export function deleteSection(s: Settings, id: string): OpResult {
  if (!findSection(s, id)) return fail('no-section');
  return { ok: true, settings: { ...s, sections: s.sections.filter((x) => x.id !== id) } };
}

export function setSectionRange(s: Settings, id: string, range: RangeKey): OpResult {
  return patchSection(s, id, (sec) => ({ ...sec, range }));
}

export function setSectionCollapsed(s: Settings, id: string, collapsed: boolean): OpResult {
  return patchSection(s, id, (sec) => ({ ...sec, collapsed }));
}

/** `ids` must be a reordering of the current section ids. */
export function reorderSections(s: Settings, ids: readonly string[]): OpResult {
  const current = s.sections.map((x) => x.id);
  if (!isPermutation(current, ids)) return fail('invalid');
  const byId = new Map(s.sections.map((x) => [x.id, x]));
  return { ok: true, settings: { ...s, sections: ids.map((id) => byId.get(id)!) } };
}

/** Why `symbol` cannot be added to the section, or null if it can. */
export function canAddSymbol(s: Settings, sectionId: string, symbol: string): SectionError | null {
  const sec = findSection(s, sectionId);
  if (!sec) return 'no-section';
  if (sec.symbols.includes(symbol)) return 'duplicate';
  if (sec.symbols.length >= MAX_SYMBOLS_PER_SECTION) return 'limit';
  const distinct = allSymbols(s);
  if (!distinct.includes(symbol) && distinct.length >= MAX_DISTINCT_SYMBOLS) return 'limit';
  return null;
}

/** Add at the top of the section. */
export function addSymbol(s: Settings, sectionId: string, symbol: string): OpResult {
  const err = canAddSymbol(s, sectionId, symbol);
  if (err) return fail(err);
  return patchSection(s, sectionId, (sec) => ({ ...sec, symbols: [symbol, ...sec.symbols] }));
}

/** Remove from that section only. */
export function removeSymbol(s: Settings, sectionId: string, symbol: string): OpResult {
  const sec = findSection(s, sectionId);
  if (!sec) return fail('no-section');
  if (!sec.symbols.includes(symbol)) return fail('not-found');
  return patchSection(s, sectionId, (x) => ({ ...x, symbols: x.symbols.filter((y) => y !== symbol) }));
}

/** `symbols` must be a reordering of the section's symbols. */
export function reorderSymbols(s: Settings, sectionId: string, symbols: readonly string[]): OpResult {
  const sec = findSection(s, sectionId);
  if (!sec) return fail('no-section');
  if (!isPermutation(sec.symbols, symbols)) return fail('invalid');
  return patchSection(s, sectionId, (x) => ({ ...x, symbols: [...symbols] }));
}

/**
 * Move `symbol` so it lands before the row currently at `toIndex` of the
 * target section (0..n). Within one section this is a reorder; between
 * sections a symbol the target already holds is refused (`duplicate`).
 */
export function moveSymbol(s: Settings, fromId: string, toId: string, symbol: string, toIndex: number): OpResult {
  const from = findSection(s, fromId);
  const to = findSection(s, toId);
  if (!from || !to) return fail('no-section');
  if (!from.symbols.includes(symbol)) return fail('not-found');
  if (!Number.isFinite(toIndex)) return fail('invalid');
  if (fromId === toId) {
    return patchSection(s, fromId, (x) => ({ ...x, symbols: moveBefore(x.symbols, symbol, toIndex) }));
  }
  if (to.symbols.includes(symbol)) return fail('duplicate');
  if (to.symbols.length >= MAX_SYMBOLS_PER_SECTION) return fail('limit');
  const at = Math.max(0, Math.min(to.symbols.length, Math.floor(toIndex)));
  const target = [...to.symbols];
  target.splice(at, 0, symbol);
  return {
    ok: true,
    settings: {
      ...s,
      sections: s.sections.map((x) => {
        if (x.id === fromId) return { ...x, symbols: x.symbols.filter((y) => y !== symbol) };
        if (x.id === toId) return { ...x, symbols: target };
        return x;
      }),
    },
  };
}
