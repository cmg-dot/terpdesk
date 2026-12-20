/**
 * Where the onboarding tour's card sits beside the thing it points at. Pure. Keeps the card inside 16px gutters: to the right of a
 * narrow target with room beside it (a sidebar item), else below, else above (a phone's bottom bar), or centered with no target.
 */

export interface TargetRect {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export type CardSide = "center" | "right" | "below" | "above";

const GUTTER = 16;
const GAP = 12;

export function placeCard(
  target: TargetRect | null,
  viewport: { w: number; h: number },
  card: { w: number; h: number },
): { side: CardSide; left: number; top: number } {
  const clampX = (x: number) => Math.round(Math.max(GUTTER, Math.min(x, viewport.w - card.w - GUTTER)));
  const clampY = (y: number) => Math.round(Math.max(GUTTER, Math.min(y, viewport.h - card.h - GUTTER)));
  if (!target) return { side: "center", left: clampX((viewport.w - card.w) / 2), top: clampY((viewport.h - card.h) / 2) };

  const centeredX = clampX(target.left + target.width / 2 - card.w / 2);
  if (target.width < viewport.w / 3 && viewport.w - target.right - GAP - GUTTER >= card.w) {
    return { side: "right", left: Math.round(target.right + GAP), top: clampY(target.top + target.height / 2 - card.h / 2) };
  }
  if (viewport.h - target.bottom - GAP - GUTTER >= card.h) return { side: "below", left: centeredX, top: Math.round(target.bottom + GAP) };
  return { side: "above", left: centeredX, top: Math.round(Math.max(GUTTER, target.top - GAP - card.h)) };
}

/** How far the tour's owl stands out above and to the left of the card's top-left corner (TourCard draws it there). */
export const OWL_OVERHANG = { top: 60, left: 12 } as const;

/** The card's own corner, placed so the owl perched above it stays on screen too: the owl and the card are placed as one box. */
export function placeTourCard(target: TargetRect | null, viewport: { w: number; h: number }, card: { w: number; h: number }): { side: CardSide; left: number; top: number } {
  const box = placeCard(target, viewport, { w: card.w, h: card.h + OWL_OVERHANG.top });
  return { ...box, top: box.top + OWL_OVERHANG.top };
}
