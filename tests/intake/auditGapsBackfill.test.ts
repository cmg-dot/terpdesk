import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { planAuditGapsBackfill } from "@/lib/auditGapsBackfill";

/**
 * The 2026-12-22 audit's data follow-up (dry run only until the owner says go): upcoming jobs from before the Dec 14 rule whose state
 * Comment never reached the preparation notes, and #202788288 (ASL + CDI, before the Dec 17 rule) still with one position. Fill-only:
 * nothing staff wrote or changed is touched. People and places are made up.
 */

const COMMENT = "Client prefers the interpreter sit to her left. Please arrive 10 minutes early and check in at the front desk on the second floor.";
const form = (opts: { note?: string; comment?: string }) =>
  [
    "1. INTERPRETER AGENCY",
    "Service Request #202788379",
    "Requestor Name: Pat Test",
    "3. APPOINTMENT INFORMATION",
    "Appointment Date: 1/12/2027",
    "Appointment Start Time: 10:00 AM",
    "Appointment End Time: 11:00 AM",
    `Appointment Note: ${opts.note ?? ""}`,
    "4. APPOINTMENT LOCATION",
    "Location: Test Clinic",
    "Address: 1115 Washington St SE, Olympia, WA 98504",
    "5. CLIENT/EMPLOYEE INFORMATION",
    "Gender: Female",
    "Hearing Identity: Deaf",
    "Specific Interpreter Requested:",
    `Comment: ${opts.comment ?? ""}`,
  ].join("\n");

const job = (raw: string, extra: Record<string, unknown> = {}, status = "booked") => ({
  status,
  canceledAt: null,
  staffEditedFields: [] as string[],
  origin: "email" as "email" | "import",
  data: { intake: { odhhSrn: "202788379", program: "WA ODHH" }, source: { rawContent: raw, subject: "Interpreter Request - 1/12/2027 - #202788379" }, ...extra },
});

describe("planAuditGapsBackfill", () => {
  it("fills blank preparation notes from the state's Comment (the Dec 8 jobs)", () => {
    const plan = planAuditGapsBackfill(job(form({ comment: COMMENT })));
    assert.equal(plan.outcome, "fill");
    assert.equal(plan.patch.prepNotes?.includes("arrive 10 minutes early"), true);
    assert.equal(plan.positions, null);
  });

  it("never overwrites preparation notes staff already wrote", () => {
    const plan = planAuditGapsBackfill(job(form({ comment: COMMENT }), { prepNotes: "Staff wrote this." }));
    assert.equal(plan.outcome, "nothing_to_fill");
    assert.deepEqual(plan.keptForStaff, []);
    assert.equal(plan.patch.prepNotes, undefined);
  });

  it("opens the second position for ASL + CDI (#202788288), from 1 to 2", () => {
    const plan = planAuditGapsBackfill(job(form({ comment: "2 languages - ASL & CDI" }), { prepNotes: "x" }, "draft"));
    assert.equal(plan.outcome, "fill");
    assert.deepEqual(plan.positions, { from: 1, to: 2 });
    assert.equal(plan.patch.positions, 2);
  });

  it("leaves positions alone when staff already added or removed one", () => {
    // A staff edit is logged as "details_updated" with the changed fields' labels (lib/requestChanges.ts): "Positions" here.
    const plan = planAuditGapsBackfill({ ...job(form({ comment: "2 languages - ASL & CDI" }), { prepNotes: "x" }), staffEditedFields: ["Positions"] });
    assert.equal(plan.outcome, "nothing_to_fill");
    assert.deepEqual(plan.keptForStaff, ["positions"]);
    assert.equal(plan.positions, null);
  });

  it("leaves positions alone when staff retired one (data.retiredPositions)", () => {
    const plan = planAuditGapsBackfill(job(form({ comment: "2 languages - ASL & CDI" }), { prepNotes: "x", retiredPositions: [2] }));
    assert.equal(plan.positions, null);
  });

  it("never refills preparation notes staff emptied on purpose (an \"Appointment notes\" edit)", () => {
    const plan = planAuditGapsBackfill({ ...job(form({ comment: COMMENT })), staffEditedFields: ["Appointment notes"] });
    assert.equal(plan.outcome, "nothing_to_fill");
    assert.deepEqual(plan.keptForStaff, ["prepNotes"]);
    assert.equal(plan.patch.prepNotes, undefined);
  });

  it("an unrelated staff edit (the time) does not stop the fill", () => {
    assert.equal(planAuditGapsBackfill({ ...job(form({ comment: COMMENT })), staffEditedFields: ["Time"] }).outcome, "fill");
  });

  it("leaves a job staff brought in by Excel import alone, and says what the email would have filled", () => {
    const plan = planAuditGapsBackfill({ ...job(form({ comment: COMMENT })), origin: "import" });
    assert.equal(plan.outcome, "imported");
    assert.equal(plan.patch.prepNotes, undefined);
    assert.deepEqual(plan.keptForStaff, ["prepNotes"]);
  });

  it("skips closed jobs and jobs with no saved email", () => {
    assert.equal(planAuditGapsBackfill(job(form({ comment: COMMENT }), {}, "Cancelled")).outcome, "closed");
    assert.equal(planAuditGapsBackfill({ ...job(""), data: { intake: {} } }).outcome, "no_stored_email");
  });
});
