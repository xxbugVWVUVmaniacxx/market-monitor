import { describe, expect, it } from 'vitest';
import * as ops from '../src/shared/sections';
import type { OpResult } from '../src/shared/sections';
import { defaultSettings } from '../src/shared/settings';
import type { Section, Settings } from '../src/shared/types';

function sec(id: string, symbols: string[] = [], extra: Partial<Section> = {}): Section {
  return { id, name: id.toUpperCase(), range: '1D', collapsed: false, symbols, ...extra };
}

function settings(...sections: Section[]): Settings {
  return { ...defaultSettings(() => 'x'), sections };
}

function ok(r: OpResult): Settings {
  if (!r.ok) throw new Error(`expected ok, got ${r.error}`);
  return r.settings;
}

const base = () => settings(sec('a', ['AAPL', 'MSFT']), sec('b', ['SPY']));

describe('section reducers', () => {
  it('create: new empty Untitled 1D section at the top', () => {
    const s = ok(ops.createSection(base(), 'n'));
    expect(s.sections.map((x) => x.id)).toEqual(['n', 'a', 'b']);
    expect(s.sections[0]).toEqual({ id: 'n', name: 'Untitled', range: '1D', collapsed: false, symbols: [] });
  });
  it('create: refuses past 20 sections and duplicate ids', () => {
    const full = settings(...Array.from({ length: 20 }, (_, i) => sec(`s${i}`)));
    expect(ops.createSection(full, 'n')).toEqual({ ok: false, error: 'limit' });
    expect(ops.createSection(base(), 'a')).toEqual({ ok: false, error: 'invalid' });
  });
  it('rename: trims and cuts to 30; empty or whitespace keeps the previous name', () => {
    expect(ok(ops.renameSection(base(), 'a', '  Tech  ')).sections[0].name).toBe('Tech');
    expect(ok(ops.renameSection(base(), 'a', 'z'.repeat(40))).sections[0].name).toBe('z'.repeat(30));
    expect(ok(ops.renameSection(base(), 'a', '   ')).sections[0].name).toBe('A');
    expect(ops.renameSection(base(), 'zz', 'x')).toEqual({ ok: false, error: 'no-section' });
  });
  it('delete, including the last remaining section', () => {
    expect(ok(ops.deleteSection(base(), 'a')).sections.map((x) => x.id)).toEqual(['b']);
    expect(ok(ops.deleteSection(settings(sec('a')), 'a')).sections).toEqual([]);
    expect(ops.deleteSection(base(), 'zz').ok).toBe(false);
  });
  it('range and collapsed', () => {
    expect(ok(ops.setSectionRange(base(), 'b', '6M')).sections[1].range).toBe('6M');
    expect(ok(ops.setSectionCollapsed(base(), 'b', true)).sections[1].collapsed).toBe(true);
  });
  it('reorder sections: permutations only', () => {
    expect(ok(ops.reorderSections(base(), ['b', 'a'])).sections.map((x) => x.id)).toEqual(['b', 'a']);
    expect(ops.reorderSections(base(), ['a'])).toEqual({ ok: false, error: 'invalid' });
    expect(ops.reorderSections(base(), ['a', 'a'])).toEqual({ ok: false, error: 'invalid' });
  });
  it('add symbol: at the top of that section; duplicate within a section refused; other sections may hold it', () => {
    expect(ok(ops.addSymbol(base(), 'a', 'NVDA')).sections[0].symbols).toEqual(['NVDA', 'AAPL', 'MSFT']);
    expect(ok(ops.addSymbol(base(), 'b', 'AAPL')).sections[1].symbols).toEqual(['AAPL', 'SPY']);
    expect(ops.addSymbol(base(), 'a', 'AAPL')).toEqual({ ok: false, error: 'duplicate' });
    expect(ops.addSymbol(base(), 'zz', 'AAPL')).toEqual({ ok: false, error: 'no-section' });
  });
  it('add symbol: 50 per section and 100 distinct overall', () => {
    const fifty = Array.from({ length: 50 }, (_, i) => `A${i}`);
    expect(ops.addSymbol(settings(sec('a', fifty)), 'a', 'X')).toEqual({ ok: false, error: 'limit' });
    const hundred = settings(sec('a', fifty), sec('b', fifty.map((s) => `B${s}`)), sec('c'));
    expect(ops.addSymbol(hundred, 'c', 'NEW')).toEqual({ ok: false, error: 'limit' });
    expect(ok(ops.addSymbol(hundred, 'c', 'A1')).sections[2].symbols).toEqual(['A1']); // not a new distinct symbol
  });
  it('remove symbol from that section only', () => {
    const s = settings(sec('a', ['AAPL']), sec('b', ['AAPL']));
    const r = ok(ops.removeSymbol(s, 'a', 'AAPL'));
    expect(r.sections.map((x) => x.symbols)).toEqual([[], ['AAPL']]);
    expect(ops.removeSymbol(s, 'a', 'SPY')).toEqual({ ok: false, error: 'not-found' });
  });
  it('reorder symbols: permutations only', () => {
    expect(ok(ops.reorderSymbols(base(), 'a', ['MSFT', 'AAPL'])).sections[0].symbols).toEqual(['MSFT', 'AAPL']);
    expect(ops.reorderSymbols(base(), 'a', ['MSFT']).ok).toBe(false);
  });
  it('move symbol between sections at an index', () => {
    const r = ok(ops.moveSymbol(base(), 'a', 'b', 'MSFT', 0));
    expect(r.sections.map((x) => x.symbols)).toEqual([['AAPL'], ['MSFT', 'SPY']]);
    expect(ok(ops.moveSymbol(base(), 'a', 'b', 'MSFT', 99)).sections[1].symbols).toEqual(['SPY', 'MSFT']);
  });
  it('move symbol within a section reorders', () => {
    expect(ok(ops.moveSymbol(base(), 'a', 'a', 'MSFT', 0)).sections[0].symbols).toEqual(['MSFT', 'AAPL']);
  });
  it('move symbol: duplicate in the target is rejected; full target is rejected', () => {
    const s = settings(sec('a', ['AAPL']), sec('b', ['AAPL', 'SPY']));
    expect(ops.moveSymbol(s, 'a', 'b', 'AAPL', 0)).toEqual({ ok: false, error: 'duplicate' });
    const full = settings(sec('a', ['X']), sec('b', Array.from({ length: 50 }, (_, i) => `B${i}`)));
    expect(ops.moveSymbol(full, 'a', 'b', 'X', 0)).toEqual({ ok: false, error: 'limit' });
    expect(ops.moveSymbol(s, 'a', 'b', 'NOPE', 0)).toEqual({ ok: false, error: 'not-found' });
    expect(ops.moveSymbol(s, 'a', 'zz', 'AAPL', 0)).toEqual({ ok: false, error: 'no-section' });
  });
  it('never mutates its input', () => {
    const s = base();
    const before = JSON.stringify(s);
    ops.addSymbol(s, 'a', 'NVDA');
    ops.moveSymbol(s, 'a', 'b', 'MSFT', 0);
    ops.createSection(s, 'n');
    ops.renameSection(s, 'a', 'Z');
    expect(JSON.stringify(s)).toBe(before);
  });
});
