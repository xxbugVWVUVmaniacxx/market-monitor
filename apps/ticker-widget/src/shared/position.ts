import type { WindowPosition } from './types';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const EDGE_MARGIN = 24;

function contains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height;
}

/** Top-right of the work area with a 24 px margin. */
export function defaultPosition(primaryWorkArea: Rect, windowWidth: number): WindowPosition {
  return {
    x: Math.round(primaryWorkArea.x + primaryWorkArea.width - windowWidth - EDGE_MARGIN),
    y: Math.round(primaryWorkArea.y + EDGE_MARGIN),
  };
}

/**
 * Use the saved position only if the window's top edge (both top corners)
 * lies inside some display's work area; otherwise fall back to the default.
 */
export function resolveWindowPosition(
  saved: WindowPosition | null,
  windowWidth: number,
  workAreas: readonly Rect[],
  primaryWorkArea: Rect,
): WindowPosition {
  if (saved) {
    const left = workAreas.some((r) => contains(r, saved.x, saved.y));
    const right = workAreas.some((r) => contains(r, saved.x + windowWidth - 1, saved.y));
    if (left && right) return saved;
  }
  return defaultPosition(primaryWorkArea, windowWidth);
}
