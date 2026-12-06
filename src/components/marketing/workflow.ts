/** How many of a workflow's `count` steps are lit when the visitor has scrolled `progress` (0 to 1) of the way through it. Pure. */
export function litSteps(progress: number, count: number): number {
  if (!Number.isFinite(progress) || count <= 0) return 0;
  return Math.min(count, Math.max(0, Math.floor(progress * count)));
}
