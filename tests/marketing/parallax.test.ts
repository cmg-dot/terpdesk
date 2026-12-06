import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parallaxRange } from "@/components/marketing/parallax";

/** The showcase layers move at three speeds for depth, but not on a phone and not for someone who asked for less motion. */

describe("parallaxRange", () => {
  it("moves the back layer least, the main layer more and the badges most, on a wide screen", () => {
    assert.deepEqual(parallaxRange("back", false, true), [12, -12]);
    assert.deepEqual(parallaxRange("main", false, true), [24, -24]);
    assert.deepEqual(parallaxRange("badge", false, true), [36, -36]);
  });
  it("does not move at all for reduced motion", () => {
    for (const layer of ["back", "main", "badge"] as const) assert.deepEqual(parallaxRange(layer, true, true), [0, 0]);
  });
  it("does not move on a narrow screen", () => {
    for (const layer of ["back", "main", "badge"] as const) assert.deepEqual(parallaxRange(layer, false, false), [0, 0]);
  });
});
