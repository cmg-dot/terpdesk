import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { jobLedger } from "@/lib/billing/lines";
import { amounts, job, position, rates, settings } from "../billing/fixtures";

/** Travel on a job that does not allow it still pays (staff approved it) but is flagged, so nothing is silently zeroed or silently paid. */
const WARNING = /does not allow travel time/i;
const withTravel = (travelEligible: boolean, travelMinutes = 60) =>
  jobLedger(job({ travelEligible, positions: [position({ workedMinutes: 120, travelMinutes, rates: rates({ stateCents: 6000 }) })] }), settings()).positions[0];

describe("the billing warning for travel on an ineligible job", () => {
  it("warns, and still pays and bills the approved travel", () => {
    const p = withTravel(false);
    assert.ok(p.warnings.some((w) => WARNING.test(w)), p.warnings.join(" | "));
    assert.equal(amounts(p.pay).travel, 6000);
    assert.equal(amounts(p.bill).travel, 6000);
    assert.equal(p.included, true);
  });
  it("is quiet on an eligible job", () => {
    assert.ok(!withTravel(true).warnings.some((w) => WARNING.test(w)));
  });
  it("is quiet when the job carries no travel at all", () => {
    assert.ok(!withTravel(false, 0).warnings.some((w) => WARNING.test(w)));
  });
  it("says it once per position, however the minutes split between day and evening", () => {
    const p = withTravel(false, 600);
    assert.equal(p.warnings.filter((w) => WARNING.test(w)).length, 1);
  });
});
