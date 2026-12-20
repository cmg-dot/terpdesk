import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, renderWhere, reset, state } from "../availability/harness";

/**
 * The Requests list reads cancelled bookings too ("Previously booked", 2026-12-20), through its own "list" scope. The "open" scope the
 * dashboard and the hours review use is unchanged, and the extra rows never change a job's status.
 */

let loadRequestRows: typeof import("@/lib/requestRows").loadRequestRows;
before(async () => {
  await install();
  ({ loadRequestRows } = await import("@/lib/requestRows"));
});
beforeEach(reset);

const offersWhere = async () => {
  const where = state.wheres.find((w) => w.table === "offers");
  return where?.condition ? (await renderWhere(where.condition)).params : null;
};

const REQUEST = {
  id: "r-1",
  title: "Job",
  createdAt: new Date("2027-01-10T17:00:00Z"),
  status: "Cancelled",
  billingStatus: null,
  canceledAt: new Date("2027-01-08T17:00:00Z"),
  cancelReason: null,
  clientRequestedCancellation: false,
  isStateJob: true,
  travelStartTime: null,
  travelEndTime: null,
  serviceCompleted: null,
  data: { details: { startsAt: "2027-01-10T17:00:00Z", endsAt: "2027-01-10T19:00:00Z" }, slotCount: 1 },
};
const OFFER = { id: "o-1", requestId: "r-1", interpreterId: "i-1", interpreterName: "William Ross", state: "cancelled", status: "cancelled", expiresAt: new Date("2027-01-01T00:00:00Z"), updatedAt: new Date("2027-01-01T00:00:00Z") };

describe("loadRequestRows offer scopes", () => {
  it("open: pending and accepted only", async () => {
    await loadRequestRows("open");
    assert.deepEqual(await offersWhere(), ["pending", "accepted"]);
  });

  it("list: pending, accepted and cancelled", async () => {
    await loadRequestRows("list");
    assert.deepEqual(await offersWhere(), ["pending", "accepted", "cancelled"]);
  });

  it("all: every offer", async () => {
    await loadRequestRows("all");
    assert.equal(await offersWhere(), null);
  });

  it("list: a cancelled job keeps its status and carries who was booked", async () => {
    state.rows.requests = [REQUEST];
    state.rows.offers = [OFFER];
    const [row] = await loadRequestRows("list");
    assert.equal(row.status, "Cancelled");
    assert.equal(row.staffedCount, 0);
    assert.deepEqual(row.previouslyBooked, [{ name: "William Ross", position: null }]);
  });
});
