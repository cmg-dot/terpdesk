import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { jobStartOf, planMeetingBackfill } from "@/lib/meetingFieldsBackfill";

/**
 * The meeting-fields backfill (production audit, 2026-12-15): repairs a meeting link saved cut at 300 characters and fills a blank link,
 * meeting ID or passcode from the job's own saved email. It never changes a value staff wrote, nor the job's format.
 */

const TEAMS =
  "https://teams.microsoft.com/l/meetup-join/19%3ameeting_NjQ5ZTFhYzQtYjE0Ny00ZDM1LWJmNTktMmQ4ZTc0OGQ5YzA2%40thread.v2/0" +
  "?context=%7b%22Tid%22%3a%2211d0e217-264e-400a-8ba0-57dcc127d72d%22%2c%22Oid%22%3a%226a0b7c33-1d2e-4f5a-9b8c-7d6e5f4a3b2c%22%7d" +
  "&anon=true&deeplinkId=8f3c2a1e-5b7d-4e9f-a1c3-2d4e6f8a0b1c&launchAgent=join_launcher&type=meetup-join&directDl=true&msLaunch=true" +
  "&enableMobilePage=true&suppressPrompt=true&correlationId=4b2d9e7f-1a3c-4e5f-8b6d-0c2e4a6f8b1d&messageId=0&language=en-US";
const CUT = TEAMS.slice(0, 300);

const RAW = [
  "Service Request #202788901",
  "3. APPOINTMENT INFORMATION",
  "Appointment Date: 12/18/2026",
  "Appointment Start Time: 10:00 AM",
  "Appointment End Time: 11:00 AM",
  "Appointment Note: Meeting ID: 245 123 456 789 Passcode: Ab12cd34",
  "4. APPOINTMENT LOCATION",
  "Location: Virtual",
  `Virtual Meeting/Platform: Microsoft Teams ${TEAMS}`,
  "5. CLIENT/EMPLOYEE INFORMATION",
  "Gender:",
].join("\n");

const job = (details: Record<string, string>, extra: { status?: string; canceled?: boolean; raw?: string | null; data?: Record<string, unknown> } = {}) => ({
  status: extra.status ?? "booked",
  canceled: extra.canceled ?? false,
  data: {
    intake: { program: "WA ODHH", odhhSrn: "202788901" },
    details: { format: "Virtual", formatCode: "virtual", ...details },
    source: extra.raw === null ? { channel: "aws_lambda_email" } : { channel: "aws_lambda_email", subject: "Interpreter Request - #202788901", rawContent: extra.raw ?? RAW },
    ...extra.data,
  },
});

describe("planMeetingBackfill", () => {
  it("a link cut at 300 characters is repaired in both link fields, and the blank meeting ID and passcode are filled", () => {
    const plan = planMeetingBackfill(job({ meetingLink: CUT, virtualLink: CUT }));
    assert.equal(plan.outcome, "repair");
    assert.deepEqual(plan.patch, { meetingLink: TEAMS, virtualLink: TEAMS, meetingId: "245 123 456 789", passcode: "Ab12cd34" });
    assert.deepEqual(plan.changes, [
      { field: "meetingLink", from: 300, to: TEAMS.length },
      { field: "virtualLink", from: 300, to: TEAMS.length },
      { field: "meetingId", from: 0, to: 15 },
      { field: "passcode", from: 0, to: 8 },
    ]);
  });

  it("a blank link is filled, and the format staff set is never touched", () => {
    const plan = planMeetingBackfill(job({ format: "In person", formatCode: "in_person" }));
    assert.equal(plan.outcome, "repair");
    assert.equal(plan.patch.meetingLink, TEAMS);
    assert.equal(plan.patch.virtualLink, TEAMS);
    assert.ok(!("format" in plan.patch) && !("formatCode" in plan.patch));
  });

  it("a meeting ID or passcode already on the job is kept", () => {
    const plan = planMeetingBackfill(job({ meetingLink: TEAMS, virtualLink: TEAMS, meetingId: "111 222 333", passcode: "staff1" }));
    assert.equal(plan.outcome, "nothing_to_repair");
    assert.deepEqual(plan.patch, {});
  });

  it("a link staff entered is never replaced, and then no meeting ID or passcode is filled from the email either", () => {
    for (const staff of ["https://zoom.us/j/99988877766", `https://teams.microsoft.com/l/meetup-join/${"x".repeat(258)}`]) {
      assert.equal(staff === "https://zoom.us/j/99988877766" || staff.length === 300, true);
      const plan = planMeetingBackfill(job({ meetingLink: staff, virtualLink: staff }));
      assert.equal(plan.outcome, "staff_link_differs", staff.slice(0, 30));
      assert.deepEqual(plan.patch, {});
    }
  });

  it("a virtualLink staff changed on its own is kept while the cut meetingLink is repaired", () => {
    const plan = planMeetingBackfill(job({ meetingLink: CUT, virtualLink: "https://zoom.us/j/99988877766" }));
    assert.equal(plan.outcome, "staff_link_differs");
    assert.deepEqual(plan.patch, {});
  });

  it("a job already whole changes nothing", () => {
    const plan = planMeetingBackfill(job({ meetingLink: TEAMS, virtualLink: TEAMS, meetingId: "245 123 456 789", passcode: "Ab12cd34" }));
    assert.equal(plan.outcome, "nothing_to_repair");
  });

  it("cancelled, voided or without a saved email: left alone", () => {
    assert.equal(planMeetingBackfill(job({}, { canceled: true })).outcome, "closed");
    assert.equal(planMeetingBackfill(job({}, { status: "Cancelled" })).outcome, "closed");
    assert.equal(planMeetingBackfill(job({}, { data: { void: { kind: "state_void", at: "2026-12-10T00:00:00.000Z" } } })).outcome, "closed");
    assert.equal(planMeetingBackfill(job({}, { raw: null })).outcome, "no_stored_email");
  });

  it("an email with no meeting link fills nothing", () => {
    const plan = planMeetingBackfill(job({ format: "In person", formatCode: "in_person" }, { raw: RAW.replace(/Virtual Meeting\/Platform: .*/, "Virtual Meeting/Platform:").replace("Location: Virtual", "Location: Family Solutions") }));
    assert.equal(plan.outcome, "nothing_to_repair");
    assert.deepEqual(plan.patch, {});
  });

  it("a job's start is the app's own rule: schedule.startsAt, or the created_at an older job keeps it in", () => {
    assert.equal(jobStartOf(new Date("2026-12-01T00:00:00Z"), { schedule: { startsAt: "2026-12-22T18:30:00.000Z" } }), "2026-12-22T18:30:00.000Z");
    assert.equal(jobStartOf(new Date("2026-12-22T18:30:00Z"), { details: { format: "Virtual" } }), "2026-12-22T18:30:00.000Z");
  });

  it("what it reports is field names and lengths only, never a link or a passcode", () => {
    const plan = planMeetingBackfill(job({ meetingLink: CUT, virtualLink: CUT }));
    const shown = JSON.stringify({ outcome: plan.outcome, changes: plan.changes });
    assert.ok(!shown.includes("https") && !shown.includes("Ab12cd34") && !shown.includes("245 123"));
  });
});
