import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { DEVICES, DESKTOP_SAFE, PHONE_BORDER, PHONE_DESIGN_W, STAGE_AREA_AT_1280, STAGE_H, STAGE_W, intersection, shifted, worstCaseOverlaps } from "@/components/marketing/showcaseGeometry";
import type { Box } from "@/components/marketing/showcaseGeometry";
import { parallaxRange } from "@/components/marketing/parallax";

/** In the hero stage the devices may overlap only where there is no text: a bezel, the desktop's icon rail and its empty gutter. */

const inside = (inner: Box, outer: Box): boolean => inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
const overlapsOf = (pair: string) => worstCaseOverlaps().filter((o) => o.pair === pair);

describe("stage geometry", () => {
  it("has overlaps to check (the tablet and the phone both tuck behind the desktop)", () => {
    assert.ok(overlapsOf("tablet-desktop").length > 0);
    assert.ok(overlapsOf("phone-desktop").length > 0);
  });
  it("lets the tablet and the desktop overlap only inside the rail", () => {
    for (const o of overlapsOf("tablet-desktop")) assert.ok(inside(o.box, shifted(DESKTOP_SAFE.rail, o.desktopDy)), JSON.stringify(o));
  });
  it("lets the phone and the desktop overlap only inside the gutter", () => {
    for (const o of overlapsOf("phone-desktop")) assert.ok(inside(o.box, shifted(DESKTOP_SAFE.gutter, o.desktopDy)), JSON.stringify(o));
  });
  it("never lets the tablet and the phone touch", () => assert.deepEqual(overlapsOf("tablet-phone"), []));
  it("keeps every device inside the stage at every parallax extreme", () => {
    const stage: Box = { x: 0, y: 0, w: STAGE_W, h: STAGE_H };
    for (const d of Object.values(DEVICES)) {
      const [from, to] = parallaxRange(d.layer, false, true);
      for (const dy of [from, to]) assert.ok(inside(shifted(d.box, dy), stage), `${d.layer} ${dy}`);
    }
  });
  it("keeps the safe zones inside the desktop and no wider than 12% of it each", () => {
    const desk = DEVICES.desktop.box;
    for (const zone of [DESKTOP_SAFE.rail, DESKTOP_SAFE.gutter]) {
      assert.ok(inside(zone, desk));
      assert.ok(zone.w <= desk.w * 0.12, String(zone.w));
    }
  });
  it("draws the phone at a real iPhone shape (about 1.9 tall for every 1 wide)", () => {
    const { w, h } = DEVICES.phone.box;
    assert.ok(h / w >= 1.8 && h / w <= 2.2, String(h / w));
  });
  it("knows the narrowest overlapped stage (a 1280px window) and the phone's design size", () => {
    assert.equal(STAGE_AREA_AT_1280, 1048);
    assert.equal(PHONE_DESIGN_W, 340);
    assert.equal(PHONE_BORDER, 7);
  });
  it("is tall enough for the phone at its largest parallax offset", () => assert.ok(STAGE_H >= 660));
  it("intersection is null for boxes that only touch", () => assert.equal(intersection({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), null));
});
