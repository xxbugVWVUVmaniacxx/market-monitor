import { isRangeKey } from './ranges';
import { cleanSectionName } from './settings';
import { normalizeSymbol } from './symbols';
import type { ColorScheme } from './theme';
import type { RangeKey } from './types';

/** A section seeded from the command line (test modes only). */
export interface SeedSection {
  name: string;
  range: RangeKey;
  symbols: string[];
}

export interface CliOptions {
  /** `--smoke` (fetch), `--smoke=cache` (restart: cache hit), `--smoke=gate` (no fetch while unfocused). */
  smoke: 'fetch' | 'cache' | 'gate' | null;
  smokeUi: 1 | 2 | null;
  screenshot: string | null;
  /** `--sections=Tech:5D:AAPL,MSFT;Macro:1Y:SPY,BTC-USD` */
  sections: SeedSection[] | null;
  /** `--collapsed=Macro,Other`: seeded sections to start collapsed. */
  collapsed: string[];
  /** `--add-cell=Tech`: open an empty add cell in that section before the screenshot. */
  addCell: string | null;
  theme: ColorScheme | null;
  compact: boolean;
  userDataDir: string | null;
  /** Internal: test runners' windows never get focus; treat them as focused. */
  assumeFocused: boolean;
}

function valueOf(argv: readonly string[], name: string): string | null {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === `--${name}`) {
      const next = argv[i + 1];
      return next !== undefined && !next.startsWith('--') ? next : '';
    }
    if (a.startsWith(`--${name}=`)) return a.slice(name.length + 3);
  }
  return null;
}

/** Parse `Name:RANGE:SYM,SYM;Name:RANGE:SYM`; malformed parts are skipped. */
export function parseSeedSections(spec: string): SeedSection[] {
  const out: SeedSection[] = [];
  for (const part of spec.split(';')) {
    const [rawName, rawRange, rawSymbols = ''] = part.split(':');
    const name = cleanSectionName(rawName);
    const range = rawRange?.trim().toUpperCase();
    if (!name || !isRangeKey(range)) continue;
    const symbols: string[] = [];
    for (const s of rawSymbols.split(',')) {
      const sym = normalizeSymbol(s);
      if (sym && !symbols.includes(sym)) symbols.push(sym);
    }
    out.push({ name, range, symbols });
  }
  return out;
}

/** Parse the app's own command-line flags (unknown flags are ignored). */
export function parseCli(argv: readonly string[]): CliOptions {
  const has = (name: string) => argv.some((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  const sections = valueOf(argv, 'sections');
  const theme = valueOf(argv, 'theme');
  const smokeUi = valueOf(argv, 'smoke-ui');
  const smoke = valueOf(argv, 'smoke');
  const collapsed = valueOf(argv, 'collapsed');
  return {
    smoke: has('smoke') ? (smoke === 'cache' || smoke === 'gate' ? smoke : 'fetch') : null,
    smokeUi: smokeUi === '1' ? 1 : smokeUi === '2' ? 2 : null,
    screenshot: valueOf(argv, 'screenshot') || null,
    sections: sections ? parseSeedSections(sections) : null,
    collapsed: collapsed
      ? collapsed
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [],
    addCell: valueOf(argv, 'add-cell') || null,
    theme: theme === 'light' || theme === 'dark' ? theme : null,
    compact: has('compact'),
    userDataDir: valueOf(argv, 'user-data-dir') || null,
    assumeFocused: has('assume-focused'),
  };
}
