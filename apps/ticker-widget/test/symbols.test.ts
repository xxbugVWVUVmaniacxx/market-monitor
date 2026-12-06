import { describe, expect, it } from 'vitest';
import { normalizeSymbol } from '../src/shared/symbols';

describe('normalizeSymbol', () => {
  it('trims and uppercases', () => {
    expect(normalizeSymbol('  aapl ')).toBe('AAPL');
    expect(normalizeSymbol('brk.b')).toBe('BRK.B');
  });
  it('accepts indices, crypto, FX and futures', () => {
    expect(normalizeSymbol('^gspc')).toBe('^GSPC');
    expect(normalizeSymbol('btc-usd')).toBe('BTC-USD');
    expect(normalizeSymbol('EURUSD=X')).toBe('EURUSD=X');
    expect(normalizeSymbol('es=f')).toBe('ES=F');
    expect(normalizeSymbol('M&M.NS')).toBe('M&M.NS');
  });
  it('rejects empty, whitespace, odd characters and non-strings', () => {
    expect(normalizeSymbol('')).toBeNull();
    expect(normalizeSymbol('   ')).toBeNull();
    expect(normalizeSymbol('AA PL')).toBeNull();
    expect(normalizeSymbol('<script>')).toBeNull();
    expect(normalizeSymbol('-ABC')).toBeNull();
    expect(normalizeSymbol('A'.repeat(25))).toBeNull();
    expect(normalizeSymbol(42)).toBeNull();
    expect(normalizeSymbol(null)).toBeNull();
  });
});
