import { describe, expect, it } from 'vitest';
import { DataUsage, formatBytes, formatUsage, responseBytes } from '../src/shared/usage';

describe('data usage counter', () => {
  it('prefers Content-Length (compressed), falls back to the decoded size', () => {
    expect(responseBytes('1724', 4865)).toEqual({ bytes: 1724, exact: true });
    expect(responseBytes(null, 8254)).toEqual({ bytes: 8254, exact: false });
    expect(responseBytes('abc', 10)).toEqual({ bytes: 10, exact: false });
  });
  it('accumulates per type and marks the total approximate after any fallback', () => {
    const u = new DataUsage();
    u.add('live', 1000, true);
    u.add('live', 500, true);
    u.add('range', 2000, true);
    expect(u.totals()).toEqual({ live: 1500, range: 2000, approximate: false });
    u.add('range', 100, false);
    u.add('live', Number.NaN, true);
    u.add('live', -5, true);
    expect(u.totals()).toEqual({ live: 1500, range: 2100, approximate: true });
  });
  it('formats KB and MB', () => {
    expect(formatBytes(0)).toBe('0.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1024 * 1023)).toBe('1023.0 KB');
    expect(formatBytes(1024 * 1024 - 1)).toBe('1.0 MB');
    expect(formatBytes(1.25 * 1024 * 1024)).toBe('1.3 MB');
    expect(formatUsage({ live: 0.9 * 1048576, range: 0.3 * 1048576, approximate: false })).toBe(
      'Data this session: 1.2 MB (live 0.9 · ranges 0.3)',
    );
    expect(formatUsage({ live: 9.1 * 1024, range: 3.2 * 1024, approximate: true })).toBe(
      'Data this session: ≈12.3 KB (live 9.1 · ranges 3.2)',
    );
  });
});
