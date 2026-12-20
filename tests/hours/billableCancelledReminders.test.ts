import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildHoursOverdueEmail } from "@/lib/hoursOverdueEmail";
import { findOverdue, markBillableCancelled } from "@/lib/hoursOverdue";
import { odhhPostJobReminderEmail } from "@/lib/jobEmails";
import { summarizeJob } from "@/lib/jobSummary";
import { odhhPostJobDue } from "@/lib/odhhPostJobReminder";

/**
 * Both reminders cover a billable cancelled booking until its form is filed (Option B, 2026-12-20): the 48-business-hour "overdue"
 * email (and the in-app banner, which reads the same list) and the ODHH post-job reminder. Not billable, voided or returned: never.
 */

// Friday 2026-11-20 9:00 to 10:00 AM PST; cancelled Thursday 9:00 AM (short notice, billable) or the Monday before (enough notice).
const STARTS = "2026-11-20T17:00:00Z";
const ENDS = "2026-11-20T18:00:00Z";
const SHORT = "2026-11-19T17:00:00Z";
const LONG = "2026-11-16T17:00:00Z";
const LATER = new Date("2026-11-30T20:00:00Z");
const SLA_START = new Date("2026-01-01T00:00:00Z");

const row = (offerId: string, offerStatus: string, opts: { cancelledAt?: string; isStateJob?: boolean; data?: Record<string, unknown>; billingStatus?: string | null } = {}) => ({
  offerId,
  requestId: `r-${offerId}`,
  interpreterId: "i-1",
  offerStatus,
  status: opts.cancelledAt ? "Cancelled" : "booked",
  canceledAt: opts.cancelledAt ? new Date(opts.cancelledAt) : null,
  billingStatus: opts.billingStatus ?? null,
  isStateJob: opts.isStateJob ?? false,
  createdAt: new Date(STARTS),
  data: { startsAt: STARTS, endsAt: ENDS, intake: { program: opts.isStateJob ? "WA ODHH" : "Private" }, ...(opts.cancelledAt ? { cancellation: { at: opts.cancelledAt } } : {}), ...opts.data },
});

describe("markBillableCancelled", () => {
  it("keeps live bookings and billable cancelled ones, and drops the rest", () => {
    const kept = markBillableCancelled(
      [
        row("live", "accepted"),
        row("billable", "cancelled", { cancelledAt: SHORT }),
        row("not-billable", "cancelled", { cancelledAt: LONG }),
        row("override", "cancelled", { cancelledAt: LONG, billingStatus: "cancelled_billable" }),
        row("voided", "cancelled", { cancelledAt: SHORT, data: { void: { at: SHORT, by: null, kind: "duplicate", note: null } } }),
        row("returned", "cancelled", { cancelledAt: SHORT, data: { void: { at: SHORT, by: null, kind: "unable_to_fill", note: null } } }),
        row("legacy", "accepted", { cancelledAt: SHORT }),
        row("withdrawn", "withdrawn"),
      ],
      { settings: { businessDayStartMinute: 480, businessDayEndMinute: 1020, cancelNoticeBusinessDays: 2 }, holidays: null },
    );
    assert.deepEqual(kept.map((r) => [r.offerId, r.cancelledBillable]), [["live", false], ["billable", true], ["override", true], ["legacy", true]]);
  });
});

describe("findOverdue with billable cancelled bookings", () => {
  const marked = (r: ReturnType<typeof row>) => ({ ...r, cancelledBillable: true });

  it("a billable cancellation with no form filed is overdue, marked as a cancellation", () => {
    const [item] = findOverdue([marked(row("a", "cancelled", { cancelledAt: SHORT }))], new Set(), LATER, SLA_START);
    assert.equal(item?.offerId, "a");
    assert.equal(item?.cancelled, true);
    assert.equal(item?.isStateJob, false);
  });

  it("the filed cancellation form ends it", () => {
    const filed = marked(row("a", "cancelled", { cancelledAt: SHORT, data: { hoursSubmissions: { 1: { cancellationForm: true, submittedAt: SHORT } } } }));
    assert.deepEqual(findOverdue([filed], new Set(), LATER, SLA_START), []);
  });

  it("State job: hours marked received, or the state's report matched, end it", () => {
    const received = marked(row("s", "cancelled", { cancelledAt: SHORT, isStateJob: true, data: { intake: { program: "WA ODHH", odhhHoursReceived: true } } }));
    assert.deepEqual(findOverdue([received], new Set(), LATER, SLA_START), []);
    const open = marked(row("s", "cancelled", { cancelledAt: SHORT, isStateJob: true }));
    assert.deepEqual(findOverdue([open], new Set(["r-s:i-1"]), LATER, SLA_START), []);
    assert.equal(findOverdue([open], new Set(), LATER, SLA_START)[0]?.isStateJob, true);
  });

  it("a cancelled booking that is not marked billable stays out, and a live one is unchanged", () => {
    assert.deepEqual(findOverdue([row("a", "cancelled", { cancelledAt: SHORT })], new Set(), LATER, SLA_START), []);
    const [live] = findOverdue([{ ...row("l", "accepted"), cancelledBillable: false }], new Set(), LATER, SLA_START);
    assert.equal(live?.cancelled, false);
  });
});

describe("the overdue email for a billable cancellation", () => {
  const summary = summarizeJob({ id: "35143c14-3c7e-4325-860e-90b857794d21", title: "Job", createdAt: new Date(STARTS), data: { startsAt: STARTS, endsAt: ENDS } });
  const base = { summary, name: "Pat", dueAt: LATER, jobUrl: "https://app.example/jobs/o-1" };

  it("State job: the ODHH Verification Form, service not completed", () => {
    const email = buildHoursOverdueEmail({ ...base, isStateJob: true, cancelled: true });
    assert.match(email.subject, /Cancellation form overdue/);
    assert.match(email.text, /cancelled with short notice/);
    assert.match(email.text, /service as not completed/);
    assert.match(email.html, /AssignmentReport\.aspx/);
  });

  it("any other job: the cancellation form in terpDESK", () => {
    const email = buildHoursOverdueEmail({ ...base, isStateJob: false, cancelled: true });
    assert.match(email.text, /Submit cancellation form: https:\/\/app\.example\/jobs\/o-1/);
  });

  it("a regular booking keeps its wording", () => {
    const email = buildHoursOverdueEmail({ ...base, isStateJob: false });
    assert.match(email.subject, /Hours overdue/);
    assert.doesNotMatch(email.text, /cancel/i);
  });
});

describe("the ODHH post-job reminder", () => {
  const NOW = Date.parse("2026-11-21T03:00:00Z");
  const EARLIEST = NOW - 2 * 864e5;
  const state = (id: string, offerStatus: string, extra: Partial<ReturnType<typeof row>> & { cancelledBillable: boolean }) => ({ ...row(id, offerStatus, { isStateJob: true, cancelledAt: offerStatus === "cancelled" ? SHORT : undefined }), title: "Job", ...extra });

  it("includes a billable cancelled ODHH booking once its time has passed, marked as a cancellation", () => {
    const due = odhhPostJobDue([state("a", "accepted", { cancelledBillable: false }), state("b", "cancelled", { cancelledBillable: true })], NOW, EARLIEST, 50);
    assert.deepEqual(due.jobs.map((j) => [j.requestId, j.cancelled]), [["r-a", false], ["r-b", true]]);
    assert.equal(due.bookedOn.get("r-b"), 1);
  });

  it("skips one already reminded and one not yet over", () => {
    const reminded = { ...state("a", "cancelled", { cancelledBillable: true }), data: { startsAt: STARTS, endsAt: ENDS, intake: { program: "WA ODHH" }, odhhRemindersSent: { "i-1": "x" } } };
    assert.deepEqual(odhhPostJobDue([reminded], NOW, EARLIEST, 50).jobs, []);
    assert.deepEqual(odhhPostJobDue([state("b", "cancelled", { cancelledBillable: true })], Date.parse(STARTS), EARLIEST, 50).jobs, []);
  });

  it("the cancellation's email asks for the form with the service not completed; the regular one is unchanged", () => {
    const summary = summarizeJob({ id: "35143c14-3c7e-4325-860e-90b857794d21", title: "Job", createdAt: new Date(STARTS), data: { startsAt: STARTS, endsAt: ENDS } });
    const cancelled = odhhPostJobReminderEmail({ name: "Pat", summary, cancelled: true });
    assert.match(cancelled.subject, /Billable cancellation/);
    assert.match(cancelled.text, /service as not completed/);
    assert.doesNotMatch(cancelled.html + cancelled.text, /—/);
    const regular = odhhPostJobReminderEmail({ name: "Pat", summary });
    assert.match(regular.subject, /Post-job action required/);
    assert.match(regular.text, /Your ODHH assignment has ended/);
  });
});
