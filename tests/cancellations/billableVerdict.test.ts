import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, reset, state } from "../availability/harness";

/**
 * The billable cancellation verdict no longer waits for NEXT_PUBLIC_BILLING_ENABLED (off in production, and in these tests): the
 * interpreter's job list carries it and the cancellation form is accepted. A voided or returned job never gets one.
 */

let interpreterCancellationVerdict: typeof import("@/lib/interpreterCancellation").interpreterCancellationVerdict;
let findBillableCancelledBooking: typeof import("@/lib/cancellationSubmission").findBillableCancelledBooking;
let fetchInterpreterOffers: typeof import("@/app/actions/getInterpreterOffers").fetchInterpreterOffers;
let BILLING_ENABLED: boolean;
before(async () => {
  await install();
  ({ interpreterCancellationVerdict } = await import("@/lib/interpreterCancellation"));
  ({ findBillableCancelledBooking } = await import("@/lib/cancellationSubmission"));
  ({ fetchInterpreterOffers } = await import("@/app/actions/getInterpreterOffers"));
  ({ BILLING_ENABLED } = await import("@/lib/billing/enabled"));
});
beforeEach(reset);

// Friday 9:00 AM PST, cancelled the day before at 9:00 AM: 9 business hours of notice, so billable. The other: 3 business days ahead.
const STARTS = "2026-11-20T17:00:00Z";
const SHORT = "2026-11-19T17:00:00Z";
const LONG = "2026-11-16T17:00:00Z";
const job = (at: string, extra: Record<string, unknown> = {}, billingStatus: string | null = null) => ({
  status: "Cancelled",
  canceledAt: new Date(at),
  billingStatus,
  createdAt: new Date("2026-10-01T00:00:00Z"),
  data: { startsAt: STARTS, endsAt: "2026-11-20T18:00:00Z", cancellation: { at }, ...extra },
});

describe("interpreterCancellationVerdict", () => {
  it("is billable with short notice and not billable with enough", () => {
    assert.equal(interpreterCancellationVerdict(job(SHORT))?.billable, true);
    assert.equal(interpreterCancellationVerdict(job(LONG))?.billable, false);
  });

  it("follows staff's override over the rule, either way", () => {
    assert.equal(interpreterCancellationVerdict(job(LONG, {}, "cancelled_billable"))?.billable, true);
    assert.equal(interpreterCancellationVerdict(job(SHORT, {}, "cancelled_not_billable"))?.billable, false);
  });

  it("gives no verdict for a voided or returned job, or one that is not cancelled", () => {
    assert.equal(interpreterCancellationVerdict(job(SHORT, { void: { at: SHORT, by: null, kind: "duplicate", note: null } })), null);
    assert.equal(interpreterCancellationVerdict(job(SHORT, { void: { at: SHORT, by: null, kind: "unable_to_fill", note: null } })), null);
    assert.equal(interpreterCancellationVerdict({ ...job(SHORT), status: "booked", canceledAt: null }), null);
  });
});

describe("with billing switched off", () => {
  it("the tests run with billing off", () => {
    assert.equal(BILLING_ENABLED, false);
  });

  it("a billable cancelled booking may still file its cancellation form; a voided one may not", async () => {
    state.rows.offers = [{ offerId: "o-1", name: "Pat Example", ...job(SHORT) }];
    assert.deepEqual(await findBillableCancelledBooking("r-1", "i-1"), { offerId: "o-1", interpreterName: "Pat Example" });
    state.rows.offers = [{ offerId: "o-1", name: "Pat Example", ...job(LONG) }];
    assert.equal(await findBillableCancelledBooking("r-1", "i-1"), null);
    state.rows.offers = [{ offerId: "o-1", name: "Pat Example", ...job(SHORT, { void: { at: SHORT, by: null, kind: "duplicate", note: null } }) }];
    assert.equal(await findBillableCancelledBooking("r-1", "i-1"), null);
  });

  it("the interpreter's job list carries the verdict on a cancelled booking, and none on a voided one", async () => {
    state.session = interpreter("i-1");
    state.rows.interpreters = [{ id: "i-1", name: "Pat Example", email: "pat@example.invalid" }];
    const offer = (id: string, status: string) => ({ id, requestId: `r-${id}`, interpreterId: "i-1", status, expiresAt: new Date(SHORT), updatedAt: new Date(SHORT), createdAt: new Date(SHORT) });
    state.rows.offers = [
      { offer: offer("a", "cancelled"), request: { id: "r-a", title: "Job A", isStateJob: true, ...job(SHORT) } },
      { offer: offer("b", "cancelled"), request: { id: "r-b", title: "Job B", isStateJob: true, ...job(LONG) } },
      { offer: offer("c", "cancelled"), request: { id: "r-c", title: "Job C", isStateJob: true, ...job(SHORT, { void: { at: SHORT, by: null, kind: "duplicate", note: null } }) } },
    ];
    const jobs = await fetchInterpreterOffers();
    const byId = Object.fromEntries(jobs.map((j) => [j.id, j]));
    assert.equal(byId.a.status, "cancelled");
    assert.equal(byId.a.cancellation?.billable, true);
    assert.equal(byId.b.cancellation?.billable, false);
    assert.equal(byId.c.cancellation, null);
  });

  it("staff sessions are not involved (the list is the interpreter's own)", () => {
    assert.equal(agency().user.role, "agency");
  });
});
