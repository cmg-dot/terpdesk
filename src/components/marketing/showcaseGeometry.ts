import { parallaxRange } from "@/components/marketing/parallax";
import type { Layer } from "@/components/marketing/parallax";

/**
 * Where the hero stage's three devices sit, in one design space (the stage is 1000 units wide). The page lays the devices out with these
 * numbers as percentages, and tests/marketing/geometry.test.ts uses the same numbers to prove that the devices overlap only where there is
 * no text: the desktop's icon-only rail (left) and its empty gutter (right), even at the extremes of the parallax travel. Pure.
 */

export interface Box { x: number; y: number; w: number; h: number }

export const STAGE_W = 1000;
export const STAGE_H = 540;

export type DeviceName = "desktop" | "tablet" | "phone";

export const DEVICES: Record<DeviceName, { box: Box; layer: Layer }> = {
  desktop: { box: { x: 240, y: 40, w: 520, h: 420 }, layer: "back" },
  tablet: { box: { x: 10, y: 150, w: 290, h: 320 }, layer: "main" },
  phone: { box: { x: 730, y: 50, w: 250, h: 440 }, layer: "badge" },
};

/** Parts of the desktop screen that carry no text, so another device may cover them. */
export const DESKTOP_SAFE: { rail: Box; gutter: Box } = {
  rail: { x: 240, y: 40, w: 60, h: 420 },
  gutter: { x: 730, y: 40, w: 30, h: 420 },
};

export function intersection(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}

export const shifted = (box: Box, dy: number): Box => ({ ...box, y: box.y + dy });

const PAIRS: [DeviceName, DeviceName][] = [["tablet", "desktop"], ["phone", "desktop"], ["tablet", "phone"]];

/** Every overlap between two devices (and how far the desktop, whose rail and gutter move with it, was shifted), with each device at either end of its parallax travel (all four combinations). */
export function worstCaseOverlaps(): { pair: string; box: Box; desktopDy: number }[] {
  const out: { pair: string; box: Box; desktopDy: number }[] = [];
  for (const [a, b] of PAIRS) {
    for (const da of parallaxRange(DEVICES[a].layer, false, true)) {
      for (const db of parallaxRange(DEVICES[b].layer, false, true)) {
        const box = intersection(shifted(DEVICES[a].box, da), shifted(DEVICES[b].box, db));
        const desktopDy = b === "desktop" ? db : 0;
        if (box) out.push({ pair: `${a}-${b}`, box, desktopDy });
      }
    }
  }
  return out;
}
