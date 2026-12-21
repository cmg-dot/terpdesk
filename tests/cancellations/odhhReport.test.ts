import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, interpreter, reset, state } from "../availability/harness";

/**
 * Josie (2026-12-21, from the State's AssignmentReport.aspx): on a BILLABLE cancelled STATE job the interpreter needs what the ODHH
 * Verification Form asks for: the date and scheduled times, the place, the Service Request ID and who cancelled (Client, DSHS/State
 * Employee or Service/Medical Provider, when the record says). The meeting link, the client's details and the notes stay hidden, and a
 * job that is not billable, or not a State job, gets none of it.
 */

let odhhCancellationReport: typeof import("@/lib/odhhCancellationReport").odhhCancellationReport;
let fetchInterpreterOffers: typeof import("@/app/actions/getInterpreterOffers").fetchInterpreterOffers;
before(async () => {
  await install();
  ({ odhhCancellationReport } = await import("@/lib/odhhCancellationReport"));
  ({ fetchInterpreterOffers } = await import("@/app/actions/getInterpreterOffers"));
});
beforeEach(reset);

// Friday 9:00 AM PST; cancelled the day before (billable) or the Monday before (not billable).
const STARTS = "2026-11-20T17:00:00Z";
const SHORT = "2026-11-19T17:00:00Z";
const LONG = "2026-11-16T17:00:00Z";

const inPerson = {
  startsAt: STARTS,
  endsAt: "2026-11-20T18:00:00Z",
  intake: { odhhSrn: "202787460", program: "ODHH", clientDob: "1980-01-02", providerOneNumber: "123456789WA" },
  details: { deafParticipant: "Casey Client", startDate: "2026-11-20", startTime: "09:00", endDate: "2026-11-20", endTime: "10:00", timeZone: "America/Los_Angeles" },
  onsite: { venue: "Seattle Children's Hospital", building: "B", floor: "3", room: "Ocean 8", address: "4800 Sand Point Way NE, Seattle, WA 98105", parking: "Lot 3", contact: "Nurse Lee" },
  prepNotes: "Casey prefers ASL. Private note for the team.",
  privateNotes: "Agency only",
};
const virtual = {
  ...inPerson,
  format: "Virtual",
  onsite: {},
  details: { ...inPerson.details, meetingLink: "https://zoom.us/j/123456789", passcode: "424242", platform: "Zoom" },
};

const cancelled = (at: string, data: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  status: "Cancelled",
  canceledAt: new Date(at),
  billingStatus: null,
  clientRequestedCancellation: false,
  isStateJob: true,
  createdAt: new Date("2026-10-01T00:00:00Z"),
  data: { ...data, cancellation: { at } },
  ...extra,
});

describe("odhhCancellationReport", () => {
  it("a billable State job: the SRN and the full place (as staff see it), with no client details, link or notes", () => {
    const report = odhhCancellationReport(cancelled(SHORT, inPerson), { billable: true, cancelledAt: SHORT }, true);
    assert.deepEqual(report, { srn: "202787460", place: "Seattle Children's Hospital · 4800 Sand Point Way NE, Seattle, WA 98105 · Building B · Floor 3 · Room Ocean 8", cancelledBy: null });
    const text = JSON.stringify(report);
    for (const secret of ["Casey", "1980-01-02", "123456789WA", "Lot 3", "Nurse Lee", "Private note", "Agency only"]) assert.ok(!text.includes(secret), `leaked ${secret}`);
  });

  it("a virtual State job names the platform, never the link or passcode", () => {
    const report = odhhCancellationReport(cancelled(SHORT, virtual), { billable: true, cancelledAt: SHORT }, true);
    assert.equal(report?.place, "Virtual · Zoom");
    const text = JSON.stringify(report);
    assert.ok(!text.includes("zoom.us") && !text.includes("424242"));
  });

  it("cancelled by: Client when staff recorded a client request; nothing when the record does not say", () => {
    assert.equal(odhhCancellationReport(cancelled(SHORT, inPerson, { clientRequestedCancellation: true }), { billable: true, cancelledAt: SHORT }, true)?.cancelledBy, "Client");
    assert.equal(odhhCancellationReport(cancelled(SHORT, inPerson), { billable: true, cancelledAt: SHORT }, true)?.cancelledBy, null);
  });

  it("none for a cancellation that is not billable, not a State job, or has no verdict", () => {
    assert.equal(odhhCancellationReport(cancelled(LONG, inPerson), { billable: false, cancelledAt: LONG }, true), null);
    assert.equal(odhhCancellationReport(cancelled(SHORT, inPerson), { billable: true, cancelledAt: SHORT }, false), null);
    assert.equal(odhhCancellationReport(cancelled(SHORT, inPerson), null, true), null);
  });
});

describe("the interpreter's job list", () => {
  const offer = (id: string) => ({ id, requestId: `r-${id}`, interpreterId: "i-1", status: "cancelled", expiresAt: new Date(SHORT), updatedAt: new Date(SHORT), createdAt: new Date(SHORT) });

  it("carries the ODHH fields on a billable cancelled State job only", async () => {
    state.session = interpreter("i-1");
    state.rows.interpreters = [{ id: "i-1", name: "Pat Example", email: "pat@example.invalid" }];
    state.rows.offers = [
      { offer: offer("a"), request: { id: "r-a", title: "Job A", ...cancelled(SHORT, inPerson, { clientRequestedCancellation: true }) } },
      { offer: offer("b"), request: { id: "r-b", title: "Job B", ...cancelled(LONG, inPerson) } },
      { offer: offer("c"), request: { id: "r-c", title: "Job C", ...cancelled(SHORT, { ...inPerson, intake: { program: "Private pay" } }, { isStateJob: false }) } },
      { offer: offer("d"), request: { id: "r-d", title: "Job D", ...cancelled(SHORT, inPerson, { billingStatus: "cancelled_not_billable" }) } },
    ];
    const jobs = await fetchInterpreterOffers();
    const byId = Object.fromEntries(jobs.map((j) => [j.id, j]));
    assert.deepEqual(byId.a.odhhReport, { srn: "202787460", place: "Seattle Children's Hospital · 4800 Sand Point Way NE, Seattle, WA 98105 · Building B · Floor 3 · Room Ocean 8", cancelledBy: "Client" });
    assert.equal(Date.parse(byId.a.startsAt), Date.parse(STARTS), "the date and scheduled times are sent");
    assert.equal(byId.b.odhhReport, null, "not billable");
    assert.equal(byId.c.odhhReport, null, "not a State job");
    assert.equal(byId.d.odhhReport, null, "staff marked it not billable");
  });

  it("still withholds the link, client and notes on the billable one", async () => {
    state.session = interpreter("i-1");
    state.rows.interpreters = [{ id: "i-1", name: "Pat Example", email: "pat@example.invalid" }];
    state.rows.offers = [{ offer: offer("v"), request: { id: "r-v", title: "Job V", ...cancelled(SHORT, virtual) } }];
    const [job] = await fetchInterpreterOffers();
    assert.equal(job.odhhReport?.place, "Virtual · Zoom");
    assert.equal(job.meetingLink, null);
    assert.equal(job.passcode, null);
    assert.equal(job.clientName, null);
    assert.equal(job.prepNotes, "");
    assert.ok(!JSON.stringify(job).includes("zoom.us/j"));
    assert.ok(!JSON.stringify(job).includes("Casey"));
  });
});
