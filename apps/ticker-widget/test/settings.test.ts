import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSettings, saveSettings, SettingsStore } from '../src/main/settings-store';
import {
  MAX_DISTINCT_SYMBOLS,
  MAX_SECTIONS,
  MAX_SYMBOLS_PER_SECTION,
  allSymbols,
  cleanSectionName,
  defaultSettings,
  validateSettings,
} from '../src/shared/settings';
import type { Settings } from '../src/shared/types';

/** Deterministic ids: s1, s2, ... */
function ids() {
  let n = 0;
  return () => `s${++n}`;
}

const anyId = expect.any(String) as unknown as string;

describe('validateSettings (v2)', () => {
  it('fresh install: one empty Watchlist section (1D), background updates off', () => {
    expect(defaultSettings(ids())).toEqual({
      version: 2,
      sections: [{ id: 's1', name: 'Watchlist', range: '1D', collapsed: false, symbols: [] }],
      compact: false,
      opacity: 0.95,
      launchAtLogin: false,
      backgroundUpdates: false,
      bounds: null,
    });
    expect(defaultSettings().sections[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns defaults for missing or garbage input', () => {
    for (const garbage of [undefined, null, 42, 'x', [], [1, 2], true]) {
      expect(validateSettings(garbage, ids())).toEqual(defaultSettings(ids()));
    }
  });

  it('migrates v1 symbols into one Watchlist section, same order, range 1D', () => {
    const v1 = { version: 1, symbols: ['AAPL', 'spy', 'BTC-USD'], compact: true, opacity: 0.7, launchAtLogin: true, bounds: { x: 5, y: 6 } };
    expect(validateSettings(v1, ids())).toEqual({
      version: 2,
      sections: [{ id: 's1', name: 'Watchlist', range: '1D', collapsed: false, symbols: ['AAPL', 'SPY', 'BTC-USD'] }],
      compact: true,
      opacity: 0.7,
      launchAtLogin: true,
      backgroundUpdates: false,
      bounds: { x: 5, y: 6 },
    });
  });

  it('migrates an empty or garbage v1 list into an empty Watchlist', () => {
    expect(validateSettings({ version: 1, symbols: [] }, ids()).sections).toEqual([
      { id: 's1', name: 'Watchlist', range: '1D', collapsed: false, symbols: [] },
    ]);
    expect(validateSettings({ symbols: 'nope' }, ids()).sections[0].symbols).toEqual([]);
  });

  it('keeps an explicitly empty v2 section list (last section deleted)', () => {
    expect(validateSettings({ version: 2, sections: [] }).sections).toEqual([]);
  });

  it('validates sections: ids, names, ranges, collapsed, symbols; drops non-objects', () => {
    const s = validateSettings(
      {
        version: 2,
        sections: [
          { id: 'a', name: '  Tech  ', range: '5D', collapsed: true, symbols: [' aapl ', 'AAPL', 7, 'bad symbol', 'msft'] },
          null,
          'x',
          { id: 'a', name: '   ', range: '2W', collapsed: 'yes', symbols: 'AAPL' },
          { id: 'bad id!', name: 'x'.repeat(40), range: '1Y' },
        ],
      },
      ids(),
    );
    expect(s.sections).toEqual([
      { id: 'a', name: 'Tech', range: '5D', collapsed: true, symbols: ['AAPL', 'MSFT'] },
      { id: 's1', name: 'Untitled', range: '1D', collapsed: false, symbols: [] },
      { id: 's2', name: 'x'.repeat(30), range: '1Y', collapsed: false, symbols: [] },
    ]);
  });

  it('allows a symbol in several sections but not twice in one', () => {
    const s = validateSettings({
      sections: [
        { id: 'a', name: 'A', symbols: ['AAPL', 'AAPL', 'SPY'] },
        { id: 'b', name: 'B', symbols: ['AAPL'] },
      ],
    });
    expect(s.sections.map((x) => x.symbols)).toEqual([['AAPL', 'SPY'], ['AAPL']]);
  });

  it('caps sections at 20, symbols at 50 per section and 100 distinct overall', () => {
    const many = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
    const s = validateSettings({
      sections: Array.from({ length: 25 }, (_, i) => ({ id: `id${i}`, name: `S${i}`, symbols: many(`X${i}Y`, 60) })),
    });
    expect(s.sections).toHaveLength(MAX_SECTIONS);
    expect(s.sections[0].symbols).toHaveLength(MAX_SYMBOLS_PER_SECTION);
    expect(s.sections[1].symbols).toHaveLength(MAX_SYMBOLS_PER_SECTION);
    expect(s.sections[2].symbols).toHaveLength(0);
    expect(allSymbols(s)).toHaveLength(MAX_DISTINCT_SYMBOLS);
    // Symbols already counted stay allowed in later sections.
    const shared = validateSettings({
      sections: [
        { id: 'a', name: 'A', symbols: many('A', 50) },
        { id: 'b', name: 'B', symbols: many('B', 50) },
        { id: 'c', name: 'C', symbols: ['A1', 'NEW'] },
      ],
    });
    expect(shared.sections[2].symbols).toEqual(['A1']);
  });

  it('clamps opacity and validates booleans and bounds', () => {
    expect(validateSettings({ opacity: 0.1 }).opacity).toBe(0.4);
    expect(validateSettings({ opacity: 3 }).opacity).toBe(1);
    expect(validateSettings({ opacity: Number.NaN }).opacity).toBe(0.95);
    expect(validateSettings({ compact: 'yes', launchAtLogin: 1, backgroundUpdates: 'on' })).toMatchObject({
      compact: false,
      launchAtLogin: false,
      backgroundUpdates: false,
    });
    expect(validateSettings({ backgroundUpdates: true }).backgroundUpdates).toBe(true);
    expect(validateSettings({ bounds: { x: 10.4, y: -20.6 } }).bounds).toEqual({ x: 10, y: -21 });
    expect(validateSettings({ bounds: { x: 'a', y: 1 } }).bounds).toBeNull();
    expect(validateSettings({ bounds: [1, 2] }).bounds).toBeNull();
  });

  it('always reports version 2', () => {
    expect(validateSettings({ version: 99 }).version).toBe(2);
  });
});

describe('cleanSectionName', () => {
  it('trims, cuts to 30 characters and rejects empty names', () => {
    expect(cleanSectionName('  Tech ')).toBe('Tech');
    expect(cleanSectionName('y'.repeat(31))).toBe('y'.repeat(30));
    expect(cleanSectionName('   ')).toBeNull();
    expect(cleanSectionName('')).toBeNull();
    expect(cleanSectionName(42)).toBeNull();
  });
});

describe('settings persistence', () => {
  let dir = '';
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });
  const tmp = () => (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticker-settings-')));

  it('returns a fresh Watchlist when the file does not exist', () => {
    expect(loadSettings(path.join(tmp(), 'settings.json'))).toEqual({ ...defaultSettings(), sections: [expect.objectContaining({ id: anyId, name: 'Watchlist' })] });
  });

  it('loads an existing v0.1 settings.json as one Watchlist section with the same order', () => {
    const file = path.join(tmp(), 'settings.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1, symbols: ['BTC-USD', 'AAPL', '^GSPC'], compact: true, opacity: 0.8, launchAtLogin: false, bounds: null }));
    const s = loadSettings(file);
    expect(s.version).toBe(2);
    expect(s.sections).toEqual([{ id: anyId, name: 'Watchlist', range: '1D', collapsed: false, symbols: ['BTC-USD', 'AAPL', '^GSPC'] }]);
    expect(s).toMatchObject({ compact: true, opacity: 0.8, backgroundUpdates: false });
  });

  it('round-trips through an atomic write (no temp file left)', () => {
    const file = path.join(tmp(), 'settings.json');
    const s: Settings = {
      ...defaultSettings(),
      sections: [
        { id: 'a', name: 'Tech', range: '5D', collapsed: false, symbols: ['AAPL', 'SPY'] },
        { id: 'b', name: 'Macro', range: '1Y', collapsed: true, symbols: ['SPY'] },
      ],
      compact: true,
      opacity: 0.6,
      backgroundUpdates: true,
      bounds: { x: 5, y: 6 },
    };
    saveSettings(file, s);
    saveSettings(file, s); // overwrite existing
    expect(loadSettings(file)).toEqual(s);
    expect(fs.readdirSync(dir)).toEqual(['settings.json']);
  });

  it('renames a corrupt file and yields defaults', () => {
    const file = path.join(tmp(), 'settings.json');
    fs.writeFileSync(file, '{ not json');
    expect(loadSettings(file).sections).toHaveLength(1);
    const files = fs.readdirSync(dir);
    expect(files.some((f) => /^settings\.corrupt-\d+\.json$/.test(f))).toBe(true);
    expect(files).not.toContain('settings.json');
  });

  it('SettingsStore validates updates and flushes to disk', () => {
    const file = path.join(tmp(), 'settings.json');
    const store = new SettingsStore(file);
    const id = store.get().sections[0].id;
    store.update({ opacity: 0.1, sections: [{ id, name: 'Main', range: '1M', collapsed: false, symbols: ['msft'] }] });
    expect(store.get().opacity).toBe(0.4);
    store.flush();
    expect(loadSettings(file)).toMatchObject({ opacity: 0.4, sections: [{ id, name: 'Main', range: '1M', symbols: ['MSFT'] }] });
  });
});
