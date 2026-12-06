import type { SparkPoint } from './types';

export interface SparkGeometry {
  /** SVG path `d` for the price line, or null when fewer than 2 points. */
  line: string | null;
  /** Y coordinate of the previous-close baseline (clamped to the box). */
  baselineY: number | null;
}

/**
 * Scale points into a `width` x `height` box (with `pad` px vertical padding).
 * The y-domain includes the previous close so the baseline is always drawn.
 */
export function sparklineGeometry(
  points: readonly SparkPoint[],
  previousClose: number | null,
  width: number,
  height: number,
  pad = 2,
): SparkGeometry {
  if (points.length < 2) return { line: null, baselineY: null };
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of points) {
    lo = Math.min(lo, p.c);
    hi = Math.max(hi, p.c);
  }
  if (previousClose !== null && Number.isFinite(previousClose)) {
    lo = Math.min(lo, previousClose);
    hi = Math.max(hi, previousClose);
  }
  const span = hi - lo || 1;
  const tspan = t1 - t0 || 1;
  const x = (t: number) => ((t - t0) / tspan) * width;
  const y = (c: number) => pad + (1 - (c - lo) / span) * (height - 2 * pad);
  const r = (n: number) => Math.round(n * 100) / 100;
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${r(x(p.t))},${r(y(p.c))}`).join('');
  const baselineY = previousClose !== null && Number.isFinite(previousClose) ? r(y(previousClose)) : null;
  return { line, baselineY };
}

/** Position (0–100 %) of `price` within [low, high], or null if the bar should be hidden. */
export function rangePosition(low: number | null, high: number | null, price: number): number | null {
  if (low === null || high === null || !(high > low)) return null;
  const pct = ((price - low) / (high - low)) * 100;
  return Math.min(100, Math.max(0, pct));
}
