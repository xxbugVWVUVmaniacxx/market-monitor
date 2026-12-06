import type { ColorScheme } from './theme';

export interface CliOptions {
  smoke: boolean;
  smokeUi: 1 | 2 | null;
  screenshot: string | null;
  symbols: string[] | null;
  theme: ColorScheme | null;
  compact: boolean;
  userDataDir: string | null;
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

/** Parse the app's own command-line flags (unknown flags are ignored). */
export function parseCli(argv: readonly string[]): CliOptions {
  const has = (name: string) => argv.some((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  const symbols = valueOf(argv, 'symbols');
  const theme = valueOf(argv, 'theme');
  const smokeUi = valueOf(argv, 'smoke-ui');
  return {
    smoke: has('smoke'),
    smokeUi: smokeUi === '1' ? 1 : smokeUi === '2' ? 2 : null,
    screenshot: valueOf(argv, 'screenshot') || null,
    symbols: symbols
      ? symbols
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : null,
    theme: theme === 'light' || theme === 'dark' ? theme : null,
    compact: has('compact'),
    userDataDir: valueOf(argv, 'user-data-dir') || null,
  };
}
