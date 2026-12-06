import { describe, expect, it } from 'vitest';
import { mapLimit } from '../src/shared/concurrency';
import { isPermutation, moveBefore } from '../src/shared/list';

describe('moveBefore (drag-to-reorder)', () => {
  const l = ['A', 'B', 'C', 'D'];
  it('moves up', () => {
    expect(moveBefore(l, 'D', 0)).toEqual(['D', 'A', 'B', 'C']);
    expect(moveBefore(l, 'C', 1)).toEqual(['A', 'C', 'B', 'D']);
  });
  it('moves down', () => {
    expect(moveBefore(l, 'A', 4)).toEqual(['B', 'C', 'D', 'A']);
    expect(moveBefore(l, 'A', 2)).toEqual(['B', 'A', 'C', 'D']);
  });
  it('is a no-op when dropped on itself or just below', () => {
    expect(moveBefore(l, 'B', 1)).toEqual(l);
    expect(moveBefore(l, 'B', 2)).toEqual(l);
  });
  it('clamps the index and ignores unknown items', () => {
    expect(moveBefore(l, 'B', 99)).toEqual(['A', 'C', 'D', 'B']);
    expect(moveBefore(l, 'B', -5)).toEqual(['B', 'A', 'C', 'D']);
    expect(moveBefore(l, 'Z', 0)).toEqual(l);
  });
});

describe('isPermutation', () => {
  it('accepts reorderings only', () => {
    expect(isPermutation(['A', 'B'], ['B', 'A'])).toBe(true);
    expect(isPermutation(['A', 'B'], ['A'])).toBe(false);
    expect(isPermutation(['A', 'B'], ['A', 'A'])).toBe(false);
    expect(isPermutation(['A', 'B'], ['A', 'C'])).toBe(false);
  });
});

describe('mapLimit', () => {
  it('keeps order and never exceeds the concurrency limit', async () => {
    let active = 0;
    let peak = 0;
    const out = await mapLimit([1, 2, 3, 4, 5, 6, 7, 8, 9], 4, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5 * (10 - n)));
      active--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18]);
    expect(peak).toBe(4);
  });
  it('handles an empty list', async () => {
    expect(await mapLimit([], 4, () => Promise.resolve(1))).toEqual([]);
  });
});
