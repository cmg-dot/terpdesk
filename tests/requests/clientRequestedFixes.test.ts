import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";

/**
 * Review fixes for "Client requested":
 * 1. Auto-book, which sits under the same checkbox in the offer form, carries the tick through to the booking.
 * 2. The box starts from what is already stored for that person, so re-offering or assigning them never silently clears it.
 */

const JOB = "7d1b5fac-174e-4017-81d9-da31d16f69ac";
const KIM = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const booked: Record<string, unknown>[] = [];

type Lib = typeof import("@/lib/clientRequested");
let lib: Lib;
let autoBook: typeof import("@/app/actions/autoBookInterpreter").autoBookInterpreter;

before(async () => {
  mock.module("@/lib/auth/guards", { namedExports: { NOT_ALLOWED_MESSAGE: "no", requireRole: async () => ({ user: { id: "staff-1", role: "agency" } }) } });
  mock.module("@/lib/agencyPermissions", { namedExports: { readPermission: async () => ({ sharesAvailability: true, allowsAutoBook: true }) } });
  mock.module("@/app/actions/interpreterFit", { namedExports: { checkInterpreterFit: async () => ({ fit: "available" }) } });
  mock.module("@/lib/directBookingFlow", {
    namedExports: {
      bookWithAnnouncements: async (params: Record<string, unknown>) => {
        booked.push(params);
        return { success: true, status: "booked", positionIndex: 1, interpreterName: "Kimberly Page", withdrawnOffers: 0, email: "sent" };
      },
    },
  });
  await install();
  lib = await import("@/lib/clientRequested");
  ({ autoBookInterpreter: autoBook } = await import("@/app/actions/autoBookInterpreter"));
});
beforeEach(() => {
  reset();
  booked.length = 0;
  state.rows.requests = [{ id: JOB, title: "Session", createdAt: new Date("2026-12-01T00:00:00Z"), data: { startsAt: "2027-01-15T17:00:00.000Z", endsAt: "2027-01-15T18:30:00.000Z", details: { format: "Virtual", timeZone: "America/Los_Angeles" } } }];
});

describe("auto-book carries the tick (finding 1)", () => {
  it("ticked or unticked, the booking is told", async () => {
    await autoBook({ jobId: JOB, interpreterId: KIM, positionIndex: 1, clientRequested: true });
    await autoBook({ jobId: JOB, interpreterId: KIM, positionIndex: 1, clientRequested: false });
    assert.deepEqual(booked.map((b) => b.clientRequested), [true, false]);
  });
  it("an older caller that sends nothing leaves the stored flag alone", async () => {
    await autoBook({ jobId: JOB, interpreterId: KIM, positionIndex: 1 });
    assert.equal(booked[0].clientRequested, undefined);
  });
});

describe("clientRequestedStart: where the box starts (finding 2)", () => {
  const kim = { id: KIM, name: "Kimberly Page" };
  it("already marked for this person: starts ticked, even for a possible match", () => {
    assert.equal(lib.clientRequestedStart("Kimberly", kim, { clientRequested: { [KIM]: true } }), true);
  });
  it("not marked yet: the exact full-name rule", () => {
    assert.equal(lib.clientRequestedStart("Kimberly Page", kim, {}), true);
    assert.equal(lib.clientRequestedStart("Kimberly", kim, {}), false);
  });
  it("someone else's mark doesn't count, and no one picked is unticked", () => {
    assert.equal(lib.clientRequestedStart("Kimberly", kim, { clientRequested: { other: true } }), false);
    assert.equal(lib.clientRequestedStart("Kimberly Page", undefined, { clientRequested: { [KIM]: true } }), false);
  });
});
