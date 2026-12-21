import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";

/**
 * The dropped-travel backfill's --apply (owner, 2026-12-22): a "Check travel times" prompt is added to a submitted timesheet that has
 * none, under the job's row lock. Nothing is counted as travel, nothing is sent. Made-up names.
 */

let runTravelChecks: typeof import("@/lib/travelChecksBackfill").runTravelChecks;
before(async () => {
  await install();
  ({ runTravelChecks } = await import("@/lib/travelChecksBackfill"));
});
beforeEach(reset);

const REQ = "7d1b5fac-174e-4017-81d9-da31d16f69ac";
const TS = "5b0e8f7e-1c2d-4e3f-8a9b-0c1d2e3f4a5b";
const REPORT = `SLICR - Assignment Report #202786556
Sign Language Interpreter Service Request Number #202786556
BOOKING Appointment Date and Time: 11/20/2026 9:00:00 AM - 11/20/2026 5:00:00 PM
Interpreter: 603 - Sample Interpreter (CT , CI )
Actual Start Time:09:00 AM
Actual End Time:05:00 PM
Travel Start Time:08:00 AM
Travel End Time:08:50 AM
Travel Start Time:05:00 PM
Travel End Time:06:10 AM
Total Miles:40
Service Complete - Yes`;
const seed = (sheetStatus = "submitted", data: Record<string, unknown> = {}) => {
  state.rows.agency_inbox = [{ requestId: REQ, bodyText: REPORT, receivedAt: new Date("2026-11-20T23:00:00Z") }];
  state.rows.requests = [{ id: REQ, createdAt: new Date("2026-11-20T17:00:00Z"), data: { details: { timeZone: "America/Los_Angeles" }, schedule: { startsAt: "2026-11-20T17:00:00.000Z", endsAt: "2026-11-21T01:00:00.000Z" }, travelWindows: { [TS]: [{ start: "2026-11-20T16:00:00.000Z", end: "2026-11-20T16:50:00.000Z" }] }, ...data } }];
  state.rows.timesheets = [{ id: TS, requestId: REQ, status: sheetStatus, interpreterName: "Sample Interpreter" }];
};
const writes = () => state.updated.filter((u) => u.table === "requests").map((u) => (u.set as { data: Record<string, any> }).data);

describe("runTravelChecks", () => {
  it("a dry run writes nothing", async () => {
    seed();
    const rows = await runTravelChecks(false);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].applied, false);
    assert.deepEqual(state.updated, []);
    assert.deepEqual(state.inserted, []);
  });

  it("--apply adds the check to the submitted timesheet, keeping its saved travel", async () => {
    seed();
    const rows = await runTravelChecks(true);
    assert.equal(rows[0].applied, true);
    const [data] = writes();
    assert.deepEqual(data.travelChecks[TS], [{ date: "2026-11-20", writtenStart: "17:00", writtenEnd: "06:10", suggestion: { start: "17:00", end: "18:10" } }]);
    assert.equal(data.travelWindows[TS].length, 1);
    const acts = state.inserted.filter((i) => i.table === "request_activity").map((i) => i.values as { kind: string; audience: string });
    assert.deepEqual(acts.map((a) => [a.kind, a.audience]), [["travel_check_added", "agency"]]);
    assert.equal(state.inserted.some((i) => i.table === "notifications"), false);
  });

  it("--apply leaves a timesheet that is no longer submitted", async () => {
    seed("approved");
    const rows = await runTravelChecks(true);
    assert.equal(rows[0].applied, false);
    assert.deepEqual(writes(), []);
  });

  it("--apply never adds checks twice", async () => {
    seed("submitted", { travelChecks: { [TS]: [] } });
    const rows = await runTravelChecks(true);
    assert.equal(rows[0].applied, false);
    assert.deepEqual(writes(), []);
  });
});
