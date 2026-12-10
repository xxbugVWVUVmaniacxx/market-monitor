import { describe, expect, it } from 'vitest';
import { downsample } from '../src/shared/downsample';
import type { SparkPoint } from '../src/shared/types';

function series(n: number, f: (i: number) => number): SparkPoint[] {
  return Array.from({ length: n }, (_, i) => ({ t: i * 1000, c: f(i) }));
}

describe('downsample', () => {
  it('returns short series unchanged (copy)', () => {
    const s = series(54, (i) => i);
    const d = downsample(s);
    expect(d).toEqual(s);
    expect(d).not.toBe(s);
  });
  it('reduces to at most 120 points, keeping first and last', () => {
    for (const n of [121, 165, 500, 2016]) {
      const s = series(n, (i) => Math.sin(i / 7) * 10 + i / 50);
      const d = downsample(s);
      expect(d.length).toBeLessThanOrEqual(120);
      expect(d.length).toBeGreaterThan(100);
      expect(d[0]).toBe(s[0]);
      expect(d.at(-1)).toBe(s.at(-1));
    }
  });
  it('preserves the extremes and time order', () => {
    const s = series(1000, (i) => (i === 333 ? 999 : i === 777 ? -999 : Math.cos(i)));
    const d = downsample(s);
    expect(d).toContain(s[333]);
    expect(d).toContain(s[777]);
    expect(Math.max(...d.map((p) => p.c))).toBe(999);
    expect(Math.min(...d.map((p) => p.c))).toBe(-999);
    for (let i = 1; i < d.length; i++) expect(d[i].t).toBeGreaterThan(d[i - 1].t);
  });
  it('honors a custom limit', () => {
    expect(downsample(series(50, (i) => i), 10).length).toBeLessThanOrEqual(10);
    expect(downsample(series(50, (i) => i), 2)).toHaveLength(2);
  });
});
