import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { litSteps } from "@/components/marketing/workflow";

/** How many of a workflow's steps are lit for how far the visitor has scrolled through it. */

describe("litSteps", () => {
  it("lights none at the start, half at the middle, and all at the end", () => {
    assert.equal(litSteps(0, 4), 0);
    assert.equal(litSteps(0.5, 4), 2);
    assert.equal(litSteps(1, 4), 4);
  });
  it("lights each step as the line reaches it", () => {
    assert.deepEqual([0.1, 0.24, 0.25, 0.49, 0.5, 0.74, 0.75, 0.99].map((p) => litSteps(p, 4)), [0, 0, 1, 1, 2, 2, 3, 3]);
  });
  it("is clamped for progress outside 0 to 1, and for odd counts", () => {
    assert.equal(litSteps(-1, 4), 0);
    assert.equal(litSteps(2, 4), 4);
    assert.equal(litSteps(0.5, 3), 1);
    assert.equal(litSteps(0.7, 3), 2);
    assert.equal(litSteps(0.5, 0), 0);
    assert.equal(litSteps(Number.NaN, 4), 0);
  });
});
