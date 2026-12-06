const SYMBOL_RE = /^[A-Z0-9^][A-Z0-9^=.\-&]{0,23}$/;

/**
 * Trim and uppercase user input. Returns null when the result is empty or
 * contains characters that never appear in Yahoo symbols.
 */
export function normalizeSymbol(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const s = input.trim().toUpperCase();
  return SYMBOL_RE.test(s) ? s : null;
}
