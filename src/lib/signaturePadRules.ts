/** When a signature pad must start again. Pure. */

/** A change this small is a scrollbar appearing (about 17 px on Windows) or rounding, not a rotated phone or a resized window. */
const REAL_CHANGE_PX = 24;

/**
 * Whether the pad must re-measure (which empties it). The first measure always does; afterwards only a real change of size, because strokes
 * would no longer line up with the finger. A scrollbar coming and going must not throw a signature away.
 */
export function shouldRefit(before: { width: number; height: number } | null, after: { width: number; height: number }): boolean {
  if (!before) return true;
  return Math.abs(after.width - before.width) >= REAL_CHANGE_PX || Math.abs(after.height - before.height) >= REAL_CHANGE_PX;
}
