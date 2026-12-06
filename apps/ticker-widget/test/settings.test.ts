import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSettings, saveSettings, SettingsStore } from '../src/main/settings-store';
import { defaultSettings, validateSettings } from '../src/shared/settings';

describe('validateSettings', () => {
  it('returns defaults for missing or garbage input', () => {
    const d = defaultSettings();
    expect(d).toEqual({ version: 1, symbols: [], compact: false, opacity: 0.95, launchAtLogin: false, bounds: null });
    for (const garbage of [undefined, null, 42, 'x', [], [1, 2], true]) {
      expect(validateSettings(garbage)).toEqual(d);
    }
  });

  it('fills missing fields with defaults', () => {
    expect(validateSettings({ symbols: ['AAPL'] })).toEqual({ ...defaultSettings(), symbols: ['AAPL'] });
  });

  it('clamps opacity to 0.4–1.0', () => {
    expect(validateSettings({ opacity: 0.1 }).opacity).toBe(0.4);
    expect(validateSettings({ opacity: 3 }).opacity).toBe(1);
    expect(validateSettings({ opacity: 0.7 }).opacity).toBe(0.7);
    expect(validateSettings({ opacity: Number.NaN }).opacity).toBe(0.95);
    expect(validateSettings({ opacity: '0.5' }).opacity).toBe(0.95);
  });

  it('normalizes symbols and drops invalid entries and duplicates', () => {
    const s = validateSettings({ symbols: [' aapl ', 'AAPL', '', 7, null, 'btc-usd', '^gspc', 'bad symbol', 'eurusd=x'] });
    expect(s.symbols).toEqual(['AAPL', 'BTC-USD', '^GSPC', 'EURUSD=X']);
  });

  it('caps the watchlist length', () => {
    const many = Array.from({ length: 80 }, (_, i) => `S${i}`);
    expect(validateSettings({ symbols: many }).symbols).toHaveLength(50);
  });

  it('validates booleans and bounds', () => {
    expect(validateSettings({ compact: 'yes', launchAtLogin: 1 })).toMatchObject({ compact: false, launchAtLogin: false });
    expect(validateSettings({ compact: true, launchAtLogin: true })).toMatchObject({ compact: true, launchAtLogin: true });
    expect(validateSettings({ bounds: { x: 10.4, y: -20.6 } }).bounds).toEqual({ x: 10, y: -21 });
    expect(validateSettings({ bounds: { x: 'a', y: 1 } }).bounds).toBeNull();
    expect(validateSettings({ bounds: { x: Infinity, y: 1 } }).bounds).toBeNull();
    expect(validateSettings({ bounds: [1, 2] }).bounds).toBeNull();
  });

  it('always reports version 1', () => {
    expect(validateSettings({ version: 99 }).version).toBe(1);
  });
});

describe('settings persistence', () => {
  let dir = '';
  afterEach(() => {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });
  const tmp = () => (dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ticker-settings-')));

  it('returns defaults when the file does not exist', () => {
    expect(loadSettings(path.join(tmp(), 'settings.json'))).toEqual(defaultSettings());
  });

  it('round-trips through an atomic write (no temp file left)', () => {
    const file = path.join(tmp(), 'settings.json');
    const s = { ...defaultSettings(), symbols: ['AAPL', 'SPY'], compact: true, opacity: 0.6, bounds: { x: 5, y: 6 } };
    saveSettings(file, s);
    saveSettings(file, s); // overwrite existing
    expect(loadSettings(file)).toEqual(s);
    expect(fs.readdirSync(dir)).toEqual(['settings.json']);
  });

  it('renames a corrupt file and yields defaults', () => {
    const file = path.join(tmp(), 'settings.json');
    fs.writeFileSync(file, '{ not json');
    expect(loadSettings(file)).toEqual(defaultSettings());
    const files = fs.readdirSync(dir);
    expect(files.some((f) => /^settings\.corrupt-\d+\.json$/.test(f))).toBe(true);
    expect(files).not.toContain('settings.json');
  });

  it('SettingsStore validates updates and flushes to disk', () => {
    const file = path.join(tmp(), 'settings.json');
    const store = new SettingsStore(file);
    store.update({ opacity: 0.1, symbols: ['msft'] });
    expect(store.get().opacity).toBe(0.4);
    store.flush();
    expect(loadSettings(file)).toMatchObject({ opacity: 0.4, symbols: ['MSFT'] });
  });
});
