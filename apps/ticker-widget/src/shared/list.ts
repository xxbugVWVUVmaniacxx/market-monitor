/**
 * Move `item` so it ends up before the element currently at `insertBefore`
 * (0..list.length; list.length means "at the end"). Returns a new array;
 * returns a copy unchanged if `item` is not in the list.
 */
export function moveBefore<T>(list: readonly T[], item: T, insertBefore: number): T[] {
  const from = list.indexOf(item);
  if (from < 0) return [...list];
  const target = Math.max(0, Math.min(list.length, Math.floor(insertBefore)));
  const out = list.filter((_, i) => i !== from);
  const at = target > from ? target - 1 : target;
  out.splice(at, 0, item);
  return out;
}

/** True when `next` contains exactly the same items as `current` (any order, no duplicates). */
export function isPermutation<T>(current: readonly T[], next: readonly T[]): boolean {
  if (current.length !== next.length) return false;
  const set = new Set(next);
  if (set.size !== next.length) return false;
  return current.every((x) => set.has(x));
}
