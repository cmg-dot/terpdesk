import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, reset, state } from "../availability/harness";

/**
 * Josie (2026-12-21): on a cancelled job's page, staff can mark the cancellation Billable or Not billable, or leave it to the automatic
 * rule (less than 2 business days of notice, Monday to Friday 8 to 5 Pacific, holidays excluded). The choice is requests.billing_status,
 * which the interpreter's verdict, the reminders and billing already follow. Works with the Billing module switched off (production).
 */

let getCancelledJobBilling: typeof import("@/app/actions/cancelledJobBilling").getCancelledJobBilling;
let setCancelledJobBilling: typeof import("@/app/actions/cancelledJobBilling").setCancelledJobBilling;
let BILLING_ENABLED: boolean;
before(async () => {
  await install();
  ({ getCancelledJobBilling, setCancelledJobBilling } = await import("@/app/actions/cancelledJobBilling"));
  ({ BILLING_ENABLED } = await import("@/lib/billing/enabled"));
});
beforeEach(reset);

const REQ = "7d1b5fac-174e-4017-81d9-da31d16f69ac";
// Friday 9:00 AM PST. SHORT: the day before (9 business hours = 1 business day, billable). LONG: the Monday before (not billable).
const STARTS = "2026-11-20T17:00:00Z";
const SHORT = "2026-11-19T17:00:00Z";
const LONG = "2026-11-16T17:00:00Z";
const row = (at: string, billingStatus: string | null = null, extra: Record<string, unknown> = {}) => ({
  id: REQ,
  status: "Cancelled",
  canceledAt: new Date(at),
  billingStatus,
  createdAt: new Date("2026-10-01T00:00:00Z"),
  data: { startsAt: STARTS, endsAt: "2026-11-20T18:00:00Z", cancellation: { at }, ...extra },
});

const activity = () => state.inserted.filter((i) => i.table === "request_activity").map((i) => i.values as { kind: string; message: string; audience: string });
const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; details: string });
const billingWrites = () => state.updated.filter((u) => u.table === "requests").map((u) => (u.set as { billingStatus?: unknown }).billingStatus);

describe("getCancelledJobBilling", () => {
  it("the automatic answer and the notice it came from", async () => {
    state.session = agency();
    state.rows.requests = [row(SHORT)];
    assert.deepEqual(await getCancelledJobBilling(REQ), { billable: true, source: "auto", ruleBillable: true, notice: "1 business day" });
    state.rows.requests = [row(LONG)];
    assert.deepEqual(await getCancelledJobBilling(REQ), { billable: false, source: "auto", ruleBillable: false, notice: "at least 2 business days" });
  });

  it("staff's choice wins and says so, keeping what the rule would say", async () => {
    state.session = agency();
    state.rows.requests = [row(LONG, "cancelled_billable")];
    assert.deepEqual(await getCancelledJobBilling(REQ), { billable: true, source: "staff", ruleBillable: false, notice: "at least 2 business days" });
  });

  it("nothing for a voided or returned job, a missing one, or an interpreter", async () => {
    state.session = agency();
    state.rows.requests = [row(SHORT, null, { void: { at: SHORT, by: null, kind: "duplicate", note: null } })];
    assert.equal(await getCancelledJobBilling(REQ), null);
    state.rows.requests = [];
    assert.equal(await getCancelledJobBilling(REQ), null);
    state.session = interpreter("i-1");
    state.rows.requests = [row(SHORT)];
    assert.equal(await getCancelledJobBilling(REQ), null);
  });
});

describe("setCancelledJobBilling", () => {
  it("runs with the Billing module switched off", () => {
    assert.equal(BILLING_ENABLED, false);
  });

  it("staff mark it billable: saved as cancelled_billable, audited with ids only, noted for the agency", async () => {
    state.session = agency();
    state.rows.requests = [row(LONG)];
    const result = await setCancelledJobBilling({ requestId: REQ, value: "billable" });
    assert.deepEqual(result, { success: true, billing: { billable: true, source: "staff", ruleBillable: false, notice: "at least 2 business days" } });
    assert.deepEqual(billingWrites(), ["cancelled_billable"]);
    assert.deepEqual(audits(), [{ userId: "staff-1", userEmail: null, action: "cancellation_billing_override", details: `requestId=${REQ}; value=billable` }]);
    assert.deepEqual(activity().map((a) => [a.kind, a.audience, a.message]), [["cancellation_billing", "agency", "Cancellation marked billable by staff"]]);
  });

  it("not billable, and back to automatic (clears the override)", async () => {
    state.session = agency();
    state.rows.requests = [row(SHORT)];
    const off = await setCancelledJobBilling({ requestId: REQ, value: "not_billable" });
    assert.ok(off.success && off.billing.billable === false && off.billing.source === "staff");
    state.rows.requests = [row(SHORT, "cancelled_not_billable")];
    const auto = await setCancelledJobBilling({ requestId: REQ, value: "auto" });
    assert.deepEqual(auto, { success: true, billing: { billable: true, source: "auto", ruleBillable: true, notice: "1 business day" } });
    assert.deepEqual(billingWrites(), ["cancelled_not_billable", null]);
    assert.deepEqual(activity().map((a) => a.message), ["Cancellation marked not billable by staff", "Cancellation billing set back to automatic (notice rule)"]);
  });

  it("choosing what is already saved writes nothing", async () => {
    state.session = agency();
    state.rows.requests = [row(SHORT, "cancelled_billable")];
    const result = await setCancelledJobBilling({ requestId: REQ, value: "billable" });
    assert.ok(result.success);
    assert.deepEqual(billingWrites(), []);
    assert.deepEqual(audits(), []);
  });

  it("agency staff only", async () => {
    state.session = interpreter("i-1");
    state.rows.requests = [row(SHORT)];
    const result = await setCancelledJobBilling({ requestId: REQ, value: "billable" });
    assert.equal(result.success, false);
    state.session = null;
    assert.equal((await setCancelledJobBilling({ requestId: REQ, value: "billable" })).success, false);
    assert.deepEqual(billingWrites(), []);
  });

  it("refuses a bad id or value, a job that is not cancelled, and a voided or returned one", async () => {
    state.session = agency();
    state.rows.requests = [row(SHORT)];
    assert.equal((await setCancelledJobBilling({ requestId: "not-a-uuid", value: "billable" })).success, false);
    assert.equal((await setCancelledJobBilling({ requestId: REQ, value: "maybe" })).success, false);
    state.rows.requests = [];
    assert.deepEqual(await setCancelledJobBilling({ requestId: REQ, value: "billable" }), { success: false, error: "Only a cancelled job can be marked billable or not billable." });
    state.rows.requests = [row(SHORT, null, { void: { at: SHORT, by: null, kind: "unable_to_fill", note: null } })];
    assert.deepEqual(await setCancelledJobBilling({ requestId: REQ, value: "billable" }), { success: false, error: "A voided or returned job is never billed." });
    assert.deepEqual(billingWrites(), []);
  });
});

describe("the switch's status line", () => {
  it("says whether the notice rule or staff decided, and what the rule says", async () => {
    const { cancelledBillingSummary } = await import("@/components/requests/CancelledBillingSwitch");
    assert.equal(cancelledBillingSummary({ billable: true, source: "auto", ruleBillable: true, notice: "1 business day" }), "Automatic: 1 business day of notice, so billable.");
    assert.equal(cancelledBillingSummary({ billable: false, source: "auto", ruleBillable: false, notice: "at least 2 business days" }), "Automatic: at least 2 business days of notice, so not billable.");
    assert.equal(cancelledBillingSummary({ billable: true, source: "staff", ruleBillable: false, notice: "at least 2 business days" }), "Set by staff. The notice rule alone says not billable (at least 2 business days of notice).");
    assert.equal(cancelledBillingSummary({ billable: true, source: "auto", ruleBillable: true, notice: "no notice" }), "Automatic: no notice, so billable.");
    assert.equal(cancelledBillingSummary({ billable: false, source: "staff", ruleBillable: false, notice: null }), "Set by staff. The notice rule alone says not billable (the times could not be read).");
  });
});
