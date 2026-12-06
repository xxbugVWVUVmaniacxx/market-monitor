import { describe, expect, it } from 'vitest';
import {
  direction,
  directionGlyph,
  formatChange,
  formatPercent,
  formatPrice,
  formatTime,
  formatAge,
  formatVolume,
} from '../src/shared/format';

const MINUS = '−';

describe('formatPrice', () => {
  it('uses 2 decimals and thousands separators at or above 1', () => {
    expect(formatPrice(345.87)).toBe('345.87');
    expect(formatPrice(45808.8312)).toBe('45,808.83');
    expect(formatPrice(1)).toBe('1.00');
    expect(formatPrice(1234567.891)).toBe('1,234,567.89');
  });
  it('uses 4 decimals below 1 (sub-$1 prices)', () => {
    expect(formatPrice(0.5)).toBe('0.5000');
    expect(formatPrice(0.123456)).toBe('0.1235');
    expect(formatPrice(0.00009)).toBe('0.0001');
    expect(formatPrice(0)).toBe('0.0000');
  });
  it('formats negatives with the real minus sign', () => {
    expect(formatPrice(-12.5)).toBe(`${MINUS}12.50`);
    expect(formatPrice(-0.25)).toBe(`${MINUS}0.2500`);
  });
});

describe('formatChange', () => {
  it('signs values with + and U+2212', () => {
    expect(formatChange(1.234)).toBe('+1.23');
    expect(formatChange(-0.98)).toBe(`${MINUS}0.98`);
    expect(formatChange(-1234.5)).toBe(`${MINUS}1,234.50`);
  });
  it('shows zero unsigned, including values that round to zero', () => {
    expect(formatChange(0)).toBe('0.00');
    expect(formatChange(-0.001)).toBe('0.00');
  });
});

describe('formatPercent', () => {
  it('signs and suffixes with " %"', () => {
    expect(formatPercent(1.2345)).toBe('+1.23 %');
    expect(formatPercent(-0.2825)).toBe(`${MINUS}0.28 %`);
    expect(formatPercent(0)).toBe('0.00 %');
    expect(formatPercent(12.005)).toMatch(/^\+12\.0[01] %$/);
  });
});

describe('formatVolume', () => {
  it.each([
    [0, '0'],
    [950, '950'],
    [999, '999'],
    [1000, '1.0K'],
    [12_345, '12.3K'],
    [999_949, '999.9K'],
    [999_950, '1.0M'],
    [33_524_654, '33.5M'],
    [1_234_567_890, '1.2B'],
    [3_153_024_000, '3.2B'],
    [50_770_378_752, '50.8B'],
    [2_500_000_000_000, '2.5T'],
  ])('%d -> %s', (v, s) => {
    expect(formatVolume(v)).toBe(s);
  });
  it('clamps negatives to 0', () => {
    expect(formatVolume(-5)).toBe('0');
  });
});

describe('formatTime', () => {
  it('formats local HH:mm:ss', () => {
    const d = new Date(2026, 11, 4, 9, 5, 7);
    expect(formatTime(d.getTime())).toBe('09:05:07');
    expect(formatTime(new Date(2026, 11, 4, 23, 59, 59).getTime())).toBe('23:59:59');
  });
});

describe('formatAge', () => {
  const now = new Date(2026, 11, 7, 10, 0, 0).getTime();
  const ago = (ms: number) => formatAge(now - ms, now);
  it('says just now under one minute, including clock skew', () => {
    expect(ago(0)).toBe('just now');
    expect(ago(59_999)).toBe('just now');
    expect(ago(-5_000)).toBe('just now');
  });
  it('counts whole minutes under an hour', () => {
    expect(ago(60_000)).toBe('1m ago');
    expect(ago(5 * 60_000 + 59_000)).toBe('5m ago');
    expect(ago(59 * 60_000 + 59_999)).toBe('59m ago');
  });
  it('switches to hours, then days', () => {
    expect(ago(60 * 60_000)).toBe('1h ago');
    expect(ago(23 * 3_600_000 + 59 * 60_000)).toBe('23h ago');
    expect(ago(24 * 3_600_000)).toBe('1d ago');
    expect(ago(50 * 3_600_000)).toBe('2d ago');
  });
});

describe('direction glyph', () => {
  it('uses ▲ for up, ▼ for down, • for exactly zero', () => {
    expect(directionGlyph(0.01)).toBe('▲');
    expect(directionGlyph(-0.01)).toBe('▼');
    expect(directionGlyph(0)).toBe('•');
  });
  it('maps to direction classes', () => {
    expect(direction(2)).toBe('up');
    expect(direction(-2)).toBe('down');
    expect(direction(0)).toBe('flat');
  });
});
