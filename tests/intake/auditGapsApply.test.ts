import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";
import { positionCount } from "@/lib/positions";

/**
 * The item 5 backfill's --apply (owner, 2026-12-22): each job is planned again under its row lock and only blank prep notes and missing
 * positions are written; Excel-imported jobs and fields staff edited are never touched. No email, no notification. Made-up people.
 */

let runAuditGaps: typeof import("@/lib/auditGapsBackfill").runAuditGaps;
before(async () => {
  await install();
  ({ runAuditGaps } = await import("@/lib/auditGapsBackfill"));
});
beforeEach(reset);

const ID = "0b5a3c1e-8d2f-4a6b-9c7d-1e2f3a4b5c6d";
const COMMENT = "Please arrive 10 minutes early and check in at the front desk on the second floor.";
const raw = (comment: string) => ["1. INTERPRETER AGENCY", "Service Request #202788379", "3. APPOINTMENT INFORMATION", "Appointment Date: 1/12/2027", "Appointment Start Time: 10:00 AM", "Appointment End Time: 11:00 AM", "Appointment Note:", "4. APPOINTMENT LOCATION", "Location: Test Clinic", "5. CLIENT/EMPLOYEE INFORMATION", "Specific Interpreter Requested:", `Comment: ${comment}`].join("\n");
const seed = (comment = COMMENT, extra: Record<string, unknown> = {}, status = "booked") => {
  state.rows.requests = [{ id: ID, status, canceledAt: null, createdAt: new Date("2027-01-12T18:00:00Z"), data: { intake: { odhhSrn: "202788379" }, schedule: { startsAt: "2027-01-12T18:00:00.000Z" }, details: { title: "kept" }, source: { rawContent: raw(comment), subject: "Interpreter Request - #202788379" }, ...extra } }];
};
const FROM = new Date("2026-12-22T00:00:00Z");
const writes = () => state.updated.filter((u) => u.table === "requests").map((u) => (u.set as { data: Record<string, unknown> }).data);
const activity = () => state.inserted.filter((i) => i.table === "request_activity").map((i) => i.values as { kind: string; audience: string; message: string });

describe("runAuditGaps", () => {
  it("a dry run writes nothing", async () => {
    seed();
    const rows = await runAuditGaps(false, FROM);
    assert.equal(rows[0].plan.outcome, "fill");
    assert.equal(rows[0].applied, false);
    assert.deepEqual(state.updated, []);
    assert.deepEqual(state.inserted, []);
  });

  it("--apply fills the blank prep notes, keeps everything else, and notes it for staff only", async () => {
    seed();
    const rows = await runAuditGaps(true, FROM);
    assert.equal(rows[0].applied, true);
    const [data] = writes();
    assert.match(String(data.prepNotes), /arrive 10 minutes early/);
    assert.deepEqual(data.details, { title: "kept" });
    assert.deepEqual(activity().map((a) => [a.kind, a.audience]), [["form_enriched", "agency"]]);
    assert.equal(state.inserted.some((i) => i.table === "notifications"), false);
  });

  it("--apply opens the second position for ASL + CDI", async () => {
    seed("2 languages - ASL & CDI", { prepNotes: "Staff wrote this." }, "draft");
    await runAuditGaps(true, FROM);
    const [data] = writes();
    assert.equal(positionCount(data), 2);
    assert.equal(data.prepNotes, "Staff wrote this.");
  });

  it("--apply never touches a job staff brought in by Excel import", async () => {
    seed();
    state.rows.request_activity = [{ requestId: ID, kind: "imported", changes: null }];
    const rows = await runAuditGaps(true, FROM);
    assert.equal(rows[0].plan.outcome, "imported");
    assert.deepEqual(writes(), []);
  });

  it("--apply never refills notes staff emptied", async () => {
    seed();
    state.rows.request_activity = [{ requestId: ID, kind: "details_updated", changes: [{ field: "Appointment notes", from: "x", to: "" }] }];
    await runAuditGaps(true, FROM);
    assert.deepEqual(writes(), []);
  });
});
