import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planTravelChecksBackfill } from "@/lib/travelChecksBackfill";

/**
 * Dry run only (owner, 2026-12-22): the state hours reports received before the travel-check fix whose leg had an impossible AM/PM and
 * was dropped. Each is read again from the Inbox copy of the email, matched to its timesheet, and the check it would get is shown. Names
 * are made up.
 */

const report = (returnEnd = "06:10 AM", name = "Sample Interpreter") => `SLICR - Assignment Report #202786556
This email is the SERVICE VERIFICATION for the assignment below.
Sign Language Interpreter Service Request Number #202786556
BOOKING Appointment Date and Time: 11/20/2026 9:00:00 AM - 11/20/2026 5:00:00 PM
Interpreter: 603 - ${name} (CT , CI )
Actual Start Time:09:00 AM
Actual End Time:05:00 PM
Total Actual Minutes:480
Travel Start Time:08:00 AM
Travel End Time:08:50 AM
Travel Start Time:05:00 PM
Travel End Time:${returnEnd}
Total Miles:40
Service Complete - Yes`;

const job = (data: Record<string, unknown> = {}) => ({
  createdAt: new Date("2026-11-20T17:00:00.000Z"),
  data: { details: { timeZone: "America/Los_Angeles" }, schedule: { startsAt: "2026-11-20T17:00:00.000Z", endsAt: "2026-11-21T01:00:00.000Z" }, ...data },
});
const sheet = (id: string, interpreterName: string, status = "approved") => ({ id, interpreterName, status });

describe("planTravelChecksBackfill", () => {
  it("finds the dropped return leg (5:00 PM to 6:10 AM) and its likely correction, on the report's own timesheet", () => {
    const plan = planTravelChecksBackfill({ reportText: report(), job: job(), sheets: [sheet("ts-1", "Sample Interpreter")] });
    assert.ok(plan);
    assert.equal(plan.srn, "202786556");
    assert.equal(plan.timesheetId, "ts-1");
    assert.equal(plan.match, "name");
    assert.deepEqual(plan.checks, [{ date: "2026-11-20", writtenStart: "17:00", writtenEnd: "06:10", suggestion: { start: "17:00", end: "18:10" } }]);
    assert.equal(plan.alreadyChecked, false);
  });

  it("returns null when every leg reads (nothing was dropped)", () => {
    assert.equal(planTravelChecksBackfill({ reportText: report("06:10 PM"), job: job(), sheets: [sheet("ts-1", "Sample Interpreter")] }), null);
  });

  it("picks the reporting interpreter's timesheet on a team job", () => {
    const plan = planTravelChecksBackfill({ reportText: report(), job: job(), sheets: [sheet("ts-1", "Other Person"), sheet("ts-2", "Sample Interpreter")] });
    assert.equal(plan?.timesheetId, "ts-2");
  });

  it("uses the only timesheet when the names do not match, and says so", () => {
    const plan = planTravelChecksBackfill({ reportText: report(), job: job(), sheets: [sheet("ts-1", "Other Person")] });
    assert.equal(plan?.timesheetId, "ts-1");
    assert.equal(plan?.match, "only");
  });

  it("names no timesheet when none, or several without the reporting name, could be it", () => {
    assert.equal(planTravelChecksBackfill({ reportText: report(), job: job(), sheets: [] })?.match, "none");
    const plan = planTravelChecksBackfill({ reportText: report(), job: job(), sheets: [sheet("ts-1", "A Person"), sheet("ts-2", "B Person")] });
    assert.equal(plan?.match, "ambiguous");
    assert.equal(plan?.timesheetId, null);
  });

  it("marks a timesheet that already has travel checks (never planned twice)", () => {
    const plan = planTravelChecksBackfill({ reportText: report(), job: job({ travelChecks: { "ts-1": [{ date: "2026-11-20", writtenStart: "17:00", writtenEnd: "06:10", suggestion: null }] } }), sheets: [sheet("ts-1", "Sample Interpreter")] });
    assert.equal(plan?.alreadyChecked, true);
  });
});
