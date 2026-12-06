import { describe, expect, it } from 'vitest';
import { clampWindowHeight, windowWidth } from '../src/shared/ipc';
import { defaultPosition, resolveWindowPosition } from '../src/shared/position';
import { rangePosition, sparklineGeometry } from '../src/shared/sparkline';

describe('sparklineGeometry', () => {
  it('needs at least 2 points', () => {
    expect(sparklineGeometry([], 1, 120, 28)).toEqual({ line: null, baselineY: null });
    expect(sparklineGeometry([{ t: 0, c: 1 }], 1, 120, 28)).toEqual({ line: null, baselineY: null });
  });
  it('spans the width and includes the previous close in the y-domain', () => {
    const g = sparklineGeometry(
      [
        { t: 0, c: 10 },
        { t: 50, c: 12 },
        { t: 100, c: 11 },
      ],
      8,
      120,
      28,
    );
    expect(g.line).toBe('M0,14L60,2L120,8');
    expect(g.baselineY).toBe(26);
  });
  it('handles flat lines without dividing by zero', () => {
    const g = sparklineGeometry(
      [
        { t: 0, c: 5 },
        { t: 1, c: 5 },
      ],
      5,
      120,
      28,
    );
    expect(g.line).not.toContain('NaN');
  });
});

describe('rangePosition', () => {
  it('places the price within the day range', () => {
    expect(rangePosition(100, 200, 150)).toBe(50);
    expect(rangePosition(100, 200, 100)).toBe(0);
    expect(rangePosition(100, 200, 250)).toBe(100);
  });
  it('hides the bar when either bound is null or they are equal', () => {
    expect(rangePosition(null, 200, 150)).toBeNull();
    expect(rangePosition(100, null, 150)).toBeNull();
    expect(rangePosition(100, 100, 100)).toBeNull();
  });
});

describe('window geometry', () => {
  const primary = { x: 0, y: 0, width: 1920, height: 1040 };
  const second = { x: 1920, y: 0, width: 1280, height: 984 };

  it('defaults to the top-right of the primary work area with a 24 px margin', () => {
    expect(defaultPosition(primary, 340)).toEqual({ x: 1920 - 340 - 24, y: 24 });
  });
  it('keeps a saved position that is on a current display', () => {
    expect(resolveWindowPosition({ x: 100, y: 100 }, 340, [primary, second], primary)).toEqual({ x: 100, y: 100 });
    expect(resolveWindowPosition({ x: 2000, y: 50 }, 340, [primary, second], primary)).toEqual({ x: 2000, y: 50 });
  });
  it('resets when the saved display is gone (laptop unplugged)', () => {
    expect(resolveWindowPosition({ x: 2000, y: 50 }, 340, [primary], primary)).toEqual({ x: 1556, y: 24 });
    expect(resolveWindowPosition({ x: 1800, y: 50 }, 340, [primary], primary)).toEqual({ x: 1556, y: 24 });
    expect(resolveWindowPosition({ x: -500, y: -500 }, 340, [primary], primary)).toEqual({ x: 1556, y: 24 });
  });
  it('resets when nothing was saved', () => {
    expect(resolveWindowPosition(null, 220, [primary], primary)).toEqual({ x: 1676, y: 24 });
  });
  it('clamps window height to 120–800 and picks width by mode', () => {
    expect(clampWindowHeight(50)).toBe(120);
    expect(clampWindowHeight(300.2)).toBe(301);
    expect(clampWindowHeight(5000)).toBe(800);
    expect(clampWindowHeight(Number.NaN)).toBe(120);
    expect(windowWidth(false)).toBe(340);
    expect(windowWidth(true)).toBe(220);
  });
});
