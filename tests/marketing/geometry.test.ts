import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEVICES, STAGE_H, STAGE_W, intersection, shifted, worstCaseOverlaps } from "@/components/marketing/showcaseGeometry";
import type { Box } from "@/components/marketing/showcaseGeometry";
import { parallaxRange } from "@/components/marketing/parallax";

/** In the hero stage the two real screenshots never overlap, at any point of the parallax travel: a picture of a screen is never covered. */

const inside = (inner: Box, outer: Box): boolean => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;

describe("stage geometry", () => {
  it("has a MacBook and a phone, and nothing else", () => assert.deepEqual(Object.keys(DEVICES).sort(), ["macbook", "phone"]));
  it("never lets the two devices touch, at any parallax extreme", () => assert.deepEqual(worstCaseOverlaps(), []));
  it("keeps a clear gap between them (at least 3% of the stage) even before the parallax moves them", () => {
    const m = DEVICES.macbook.box;
    const p = DEVICES.phone.box;
    assert.ok(p.x - (m.x + m.w) >= STAGE_W * 0.03, String(p.x - (m.x + m.w)));
  });
  it("keeps every device inside the stage at every parallax extreme", () => {
    const stage: Box = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };
    for (const d of Object.values(DEVICES)) {
      const [from, to] = parallaxRange(d.layer, false, true);
      for (const dy of [from, to]) assert.ok(inside(shifted(d.box, dy), stage), `${d.layer} ${dy}`);
    }
  });
  it("draws the phone at a real iPhone shape (2.0 to 2.4 tall for every 1 wide, with its status bar)", () => {
    const { w, h } = DEVICES.phone.box;
    assert.ok(h / w >= 2.0 && h / w <= 2.4, String(h / w));
  });
  it("draws the MacBook at the shape of its frame (a 1440 by 900 screen, a lid and a base: about 0.67 tall for every 1 wide)", () => {
    const { w, h } = DEVICES.macbook.box;
    assert.ok(h / w >= 0.64 && h / w <= 0.7, String(h / w));
  });
  it("is tall enough for the phone at its largest parallax offset", () => assert.ok(STAGE_H >= 660));
  it("intersection is null for boxes that only touch", () => assert.equal(intersection({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), null));
  it("intersection finds a real overlap", () => assert.deepEqual(intersection({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }), { x: 5, y: 5, w: 5, h: 5 }));
});
