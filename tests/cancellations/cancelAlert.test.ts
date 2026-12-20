import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { install, reset } from "../availability/harness";

/**
 * The cancellation alert no longer says "No action is needed." to everyone (Kimberly Page, 2026-12-20): a billable cancellation asks for
 * the ODHH Verification Form (State) or the cancellation form (any other job). Emails stay free of the SRN, the place and notes.
 */

const sent: { event: string; interpreterId: string }[] = [];
let cancelAlertEvent: typeof import("@/lib/lifecycleAlerts").cancelAlertEvent;
let interpreterAlertEmail: typeof import("@/lib/lifecycleAlerts").interpreterAlertEmail;
let afterCancel: typeof import("@/lib/cancelJob").afterCancel;

before(async () => {
  await install();
  ({ cancelAlertEvent, interpreterAlertEmail } = await import("@/lib/lifecycleAlerts"));
  mock.module("@/lib/lifecycleAlerts", {
    namedExports: {
      cancelAlertEvent,
      alertInterpreter: async (p: { event: string; interpreterId: string }) => {
        sent.push({ event: p.event, interpreterId: p.interpreterId });
      },
    },
  });
  ({ afterCancel } = await import("@/lib/cancelJob"));
});
beforeEach(() => {
  reset();
  sent.length = 0;
});

let summary: import("@/lib/jobSummary").JobSummary;
before(async () => {
  const { summarizeJob } = await import("@/lib/jobSummary");
  summary = summarizeJob({ id: "35143c14-3c7e-4325-860e-90b857794d21", title: "Job", createdAt: new Date("2026-11-20T17:00:00Z"), data: { startsAt: "2026-11-20T17:00:00Z", endsAt: "2026-11-20T18:00:00Z", intake: { program: "WA ODHH", odhhSrn: "202788452" }, onsite: { venue: "Harborview", address: "325 9th Ave" } } });
});

describe("cancelAlertEvent", () => {
  it("names the alert from the verdict and whether it is a State job", () => {
    assert.equal(cancelAlertEvent({ billable: true }, true), "booking_cancelled_billable_state");
    assert.equal(cancelAlertEvent({ billable: true }, false), "booking_cancelled_billable");
    assert.equal(cancelAlertEvent({ billable: false }, true), "booking_cancelled");
    assert.equal(cancelAlertEvent(null, false), "booking_cancelled");
  });
});

describe("the alert's wording", () => {
  it("not billable: still says no action is needed", () => {
    const email = interpreterAlertEmail("booking_cancelled", summary, true, "https://app.example/jobs/o-1");
    assert.match(email.text, /No action is needed\./);
  });

  it("billable State job: asks for the ODHH Verification Form, with its button", () => {
    const email = interpreterAlertEmail("booking_cancelled_billable_state", summary, true, "https://app.example/jobs/o-1");
    assert.doesNotMatch(email.text, /No action is needed/);
    assert.match(email.text, /billable/);
    assert.match(email.text, /ODHH Verification Form/);
    assert.match(email.text, /service as not completed/);
    assert.match(email.html, /AssignmentReport\.aspx/);
    assert.match(email.html, /https:\/\/app\.example\/jobs\/o-1/);
  });

  it("billable non-State job: asks for the cancellation form in terpDESK", () => {
    const email = interpreterAlertEmail("booking_cancelled_billable", summary, true, "https://app.example/jobs/o-1");
    assert.doesNotMatch(email.text, /No action is needed/);
    assert.match(email.text, /cancellation form/);
  });

  it("billable non-State job without a login: the agency follows up", () => {
    const email = interpreterAlertEmail("booking_cancelled_billable", summary, false, null);
    assert.match(email.text, /agency will contact you/);
  });

  it("no em dashes, and nothing identifying in any of them", () => {
    for (const event of ["booking_cancelled", "booking_cancelled_billable", "booking_cancelled_billable_state"] as const) {
      const email = interpreterAlertEmail(event, summary, true, "https://app.example/jobs/o-1");
      assert.doesNotMatch(email.html + email.text + email.subject, /—/);
      assert.doesNotMatch(email.html + email.text, /SRN|202788452|Harborview|325 9th|APT-/);
    }
  });
});

describe("afterCancel sends the alert that fits the cancellation", () => {
  const updated = (at: string, isStateJob: boolean, extra: Record<string, unknown> = {}) => ({
    id: "r-1",
    status: "Cancelled",
    canceledAt: new Date(at),
    billingStatus: null,
    isStateJob,
    createdAt: new Date("2026-10-01T00:00:00Z"),
    data: { startsAt: "2026-11-20T17:00:00Z", endsAt: "2026-11-20T18:00:00Z", cancellation: { at }, ...extra },
  });
  const run = (row: ReturnType<typeof updated>) =>
    afterCancel("r-1", { status: "cancelled", updated: row as never, live: [{ id: "o-1", interpreterId: "i-1", status: "accepted" }], noticeHours: 24 }, { clientRequested: false, actorLabel: "Agency staff" });

  it("short notice on a State job: the billable State alert", async () => {
    await run(updated("2026-11-19T17:00:00Z", true));
    assert.deepEqual(sent, [{ event: "booking_cancelled_billable_state", interpreterId: "i-1" }]);
  });

  it("short notice on any other job: the billable alert", async () => {
    await run(updated("2026-11-19T17:00:00Z", false));
    assert.deepEqual(sent, [{ event: "booking_cancelled_billable", interpreterId: "i-1" }]);
  });

  it("enough notice: the plain alert", async () => {
    await run(updated("2026-11-16T17:00:00Z", true));
    assert.deepEqual(sent, [{ event: "booking_cancelled", interpreterId: "i-1" }]);
  });
});
