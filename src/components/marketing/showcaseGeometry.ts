import { parallaxRange } from "@/components/marketing/parallax";
import type { Layer } from "@/components/marketing/parallax";

/**
 * Where the hero stage's three devices sit, in one design space (the stage is 1000 units wide). The page lays the devices out with these
 * numbers as percentages, and tests/marketing/geometry.test.ts uses the same numbers to prove that the devices overlap only where there is
 * no text: the desktop's icon-only rail (left) and its empty gutter (right), even at the extremes of the parallax travel. Pure.
 */

export interface Box { x: number; y: number; w: number; h: number }

export const STAGE_W = 1000;
export const STAGE_H = 670;

/** The narrowest overlapped stage, in px: a 1280px window less a 15px scrollbar, the hero's 48px padding, capped at the 1160px container, less the stage's 64px padding. */
export const STAGE_AREA_AT_1280 = 1048;
/** The phone is drawn as a 340px-wide real phone (one em is one design pixel), inside a 7px bezel. */
export const PHONE_DESIGN_W = 340;
export const PHONE_BORDER = 7;

export type DeviceName = "desktop" | "tablet" | "phone";

export const DEVICES: Record<DeviceName, { box: Box; layer: Layer }> = {
  desktop: { box: { x: 270, y: 100, w: 460, h: 400 }, layer: "back" },
  tablet: { box: { x: 25, y: 160, w: 300, h: 380 }, layer: "main" },
  phone: { box: { x: 675, y: 50, w: 300, h: 570 }, layer: "badge" },
};

/** Parts of the desktop screen that carry no text, so another device may cover them. */
export const DESKTOP_SAFE: { rail: Box; gutter: Box } = {
  rail: { x: 270, y: 100, w: 55, h: 400 },
  gutter: { x: 675, y: 100, w: 55, h: 400 },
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
