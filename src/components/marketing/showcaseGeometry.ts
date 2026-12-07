import { parallaxRange } from "@/components/marketing/parallax";
import type { Layer } from "@/components/marketing/parallax";

/**
 * Where the hero stage's two devices sit, in one design space (the stage is 1000 units wide). The page lays the devices out with these numbers
 * as percentages, and tests/marketing/geometry.test.ts uses the same numbers to prove that they never overlap, even at the extremes of the
 * parallax travel: each is a picture of a whole screen, and none may be covered. Pure.
 */

export interface Box { x: number; y: number; w: number; h: number }

export const STAGE_W = 1000;
export const STAGE_H = 670;

export type DeviceName = "macbook" | "phone";

export const DEVICES: Record<DeviceName, { box: Box; layer: Layer }> = {
  macbook: { box: { x: 20, y: 110, w: 640, h: 430 }, layer: "back" },
  phone: { box: { x: 710, y: 50, w: 260, h: 580 }, layer: "badge" },
};

export function intersection(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}

export const shifted = (box: Box, dy: number): Box => ({ ...box, y: box.y + dy });

/** Every overlap between the two devices, with each at either end of its parallax travel (all four combinations). Expected: none. */
export function worstCaseOverlaps(): { pair: string; box: Box }[] {
  const out: { pair: string; box: Box }[] = [];
  for (const da of parallaxRange(DEVICES.macbook.layer, false, true)) {
    for (const db of parallaxRange(DEVICES.phone.layer, false, true)) {
      const box = intersection(shifted(DEVICES.macbook.box, da), shifted(DEVICES.phone.box, db));
      if (box) out.push({ pair: "macbook-phone", box });
    }
  }
  return out;
}
