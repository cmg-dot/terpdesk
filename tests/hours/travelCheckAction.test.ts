import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, reset, state } from "../availability/harness";
import { wallClockToUtc } from "@/utils/timezone";

/**
 * Hours review's "Check travel times" (2026-12-22 audit): staff confirm the likely correction (or their own times), or leave the leg out.
 * Nothing is ever corrected without them. Agency staff only; audited with ids only.
 */

let resolveTravelCheck: typeof import("@/app/actions/travelCheck").resolveTravelCheck;
before(async () => {
  await install();
  ({ resolveTravelCheck } = await import("@/app/actions/travelCheck"));
});
beforeEach(reset);

const ZONE = "America/Los_Angeles";
const DAY = "2026-11-20";
const REQ = "7d1b5fac-174e-4017-81d9-da31d16f69ac";
const TS = "5b0e8f7e-1c2d-4e3f-8a9b-0c1d2e3f4a5b";
const OUT = { start: wallClockToUtc(`${DAY}T08:00:00`, ZONE), end: wallClockToUtc(`${DAY}T08:50:00`, ZONE) };
const CHECK = { date: DAY, writtenStart: "17:00", writtenEnd: "06:10", suggestion: { start: "17:00", end: "18:10" } };

function seed(travelStart: Date | null = new Date(OUT.start)) {
  state.rows.requests = [{ status: "awaiting_review", createdAt: new Date(OUT.start), data: { details: { timeZone: "Pacific Time — Seattle, Los Angeles" }, travelWindows: { [TS]: [OUT] }, travelChecks: { [TS]: [CHECK] } } }];
  state.rows.timesheets = [{ id: TS, travelStart }];
}
const requestWrites = () => state.updated.filter((u) => u.table === "requests").map((u) => (u.set as { data: Record<string, any> }).data);
const sheetWrites = () => state.updated.filter((u) => u.table === "timesheets").map((u) => u.set as Record<string, unknown>);
const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; details: string });
const activity = () => state.inserted.filter((i) => i.table === "request_activity").map((i) => i.values as { kind: string; audience: string; message: string });

describe("resolveTravelCheck", () => {
  it("saves the confirmed leg into that timesheet's travel and closes the check", async () => {
    state.session = agency();
    seed();
    const result = await resolveTravelCheck({ requestId: REQ, timesheetId: TS, index: 0, action: "save", start: "17:00", end: "18:10" });
    assert.ok(result.success, JSON.stringify(result));
    assert.equal(result.travelWindows.length, 2);
    assert.deepEqual(result.travelChecks, []);
    const [data] = requestWrites();
    assert.equal(data.travelWindows[TS].length, 2);
    assert.equal(data.travelWindows[TS][1].start, wallClockToUtc(`${DAY}T17:00:00`, ZONE));
    assert.equal(TS in data.travelChecks, false, "a timesheet with no checks left keeps no empty list");
    assert.deepEqual(sheetWrites(), [], "the timesheet already had its first leg");
    assert.equal(audits()[0].action, "travel_check_resolved");
    assert.match(audits()[0].details, /^requestId=[0-9a-f-]+; timesheetId=[0-9a-f-]+; action=save$/);
    assert.deepEqual(activity().map((a) => [a.kind, a.audience]), [["travel_checked", "agency"]]);
  });

  it("fills the timesheet's own travel window when it had none", async () => {
    state.session = agency();
    seed(null);
    state.rows.requests = [{ ...(state.rows.requests[0] as object), data: { travelChecks: { [TS]: [CHECK] } } }];
    const result = await resolveTravelCheck({ requestId: REQ, timesheetId: TS, index: 0, action: "save", start: "17:00", end: "18:10" });
    assert.ok(result.success);
    assert.equal(sheetWrites().length, 1);
    assert.equal((sheetWrites()[0].travelStartTime as Date).toISOString(), new Date(wallClockToUtc(`${DAY}T17:00:00`, ZONE)).toISOString());
  });

  it("leaving the leg out closes the check and adds no travel", async () => {
    state.session = agency();
    seed();
    const result = await resolveTravelCheck({ requestId: REQ, timesheetId: TS, index: 0, action: "dismiss" });
    assert.ok(result.success);
    assert.deepEqual(result.travelWindows, [OUT]);
    assert.deepEqual(requestWrites()[0].travelWindows[TS], [OUT]);
  });

  it("refuses still-impossible times and writes nothing", async () => {
    state.session = agency();
    seed();
    const result = await resolveTravelCheck({ requestId: REQ, timesheetId: TS, index: 0, action: "save", start: "17:00", end: "06:10" });
    assert.equal(result.success, false);
    assert.deepEqual(requestWrites(), []);
    assert.deepEqual(audits(), []);
  });

  it("refuses an interpreter, a malformed input, and a timesheet that is not on this job", async () => {
    state.session = interpreter("i-1");
    seed();
    assert.equal((await resolveTravelCheck({ requestId: REQ, timesheetId: TS, index: 0, action: "dismiss" })).success, false);
    state.session = agency();
    assert.equal((await resolveTravelCheck({ requestId: "x", timesheetId: TS, index: 0, action: "dismiss" })).success, false);
    assert.equal((await resolveTravelCheck({ requestId: REQ, timesheetId: TS, index: 0, action: "save", start: "5pm", end: "6pm" })).success, false);
    state.rows.timesheets = [];
    assert.equal((await resolveTravelCheck({ requestId: REQ, timesheetId: TS, index: 0, action: "dismiss" })).success, false);
    assert.deepEqual(requestWrites(), []);
  });
});
