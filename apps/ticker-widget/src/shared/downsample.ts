import { DATA_CONFIG } from './ranges';
import type { SparkPoint } from './types';

/**
 * Reduce a series to at most `max` points with bucketed min/max: the first
 * and last points are always kept, the interior is split into
 * floor((max − 2) / 2) buckets and each contributes its lowest and highest
 * point (in time order). Every extreme of the series therefore survives.
 */
export function downsample(points: readonly SparkPoint[], max: number = DATA_CONFIG.maxSeriesPoints): SparkPoint[] {
  const n = points.length;
  if (n <= max) return [...points];
  if (max < 4) return max <= 1 ? points.slice(0, Math.max(0, max)) : [points[0], points[n - 1]];
  const interior = n - 2;
  const buckets = Math.floor((max - 2) / 2);
  const out: SparkPoint[] = [points[0]];
  for (let b = 0; b < buckets; b++) {
    const start = 1 + Math.floor((b * interior) / buckets);
    const end = 1 + Math.floor(((b + 1) * interior) / buckets);
    if (end <= start) continue;
    let lo = start;
    let hi = start;
    for (let i = start + 1; i < end; i++) {
      if (points[i].c < points[lo].c) lo = i;
      if (points[i].c > points[hi].c) hi = i;
    }
    if (lo === hi) out.push(points[lo]);
    else if (lo < hi) out.push(points[lo], points[hi]);
    else out.push(points[hi], points[lo]);
  }
  out.push(points[n - 1]);
  return out;
}
