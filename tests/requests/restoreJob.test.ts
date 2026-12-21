import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableName } from "drizzle-orm";
import type { Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { cancelJobCore } from "@/lib/cancelJob";
import { bookingsClosedBy, restoreJobCore } from "@/lib/restoreJob";
import { interpreterAlertEmail } from "@/lib/lifecycleAlerts";
import { summarizeJob } from "@/lib/jobSummary";

/**
 * Josie's item 7 (2026-12-17): "Restore job" on a cancelled request. Bookings the cancellation closed come back for interpreters who are
 * still free; a position whose interpreter is no longer free (or had nobody) comes back open. New cancellations save the booking ids;
 * older ones are matched by the cancellation's own time.
 */

const REQ = "7d1b5fac-174e-4017-81d9-da31d16f69ac";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const C = "33333333-3333-4333-8333-333333333333";
const O1 = "aaaaaaaa-0000-4000-8000-000000000001";
const O2 = "aaaaaaaa-0000-4000-8000-000000000002";
const O3 = "aaaaaaaa-0000-4000-8000-000000000003";
const O4 = "aaaaaaaa-0000-4000-8000-000000000004";
const T = new Date("2026-12-16T15:00:00.000Z");
const NOW = new Date("2026-12-17T15:00:00.000Z");
const future = { startsAt: "2027-01-15T17:00:00.000Z", endsAt: "2027-01-15T19:00:00.000Z" };

const teamData = (cancellation: Record<string, unknown> | undefined) => ({
  ...future,
  slotCount: 2,
  offerPositions: { [O1]: 1, [O2]: 2, [O3]: 2 },
  slots: [{ positionIndex: 1, reservedBy: A, interpreterName: "Avery" }, { positionIndex: 2, reservedBy: B, interpreterName: "Blake" }],
  assignedInterpreterId: A,
  position2InterpreterId: B,
  position2InterpreterName: "Blake",
  ...(cancellation ? { cancellation } : {}),
});
const offerRows = [
  { id: O1, interpreterId: A, status: "cancelled", updatedAt: T },
  { id: O2, interpreterId: B, status: "cancelled", updatedAt: new Date(T.getTime() + 300) },
  // Removed from Position 2 a day before the cancellation: not a booking the cancellation closed.
  { id: O3, interpreterId: C, status: "cancelled", updatedAt: new Date(T.getTime() - 86_400_000) },
  // An open offer the cancellation withdrew: never turned back into a booking.
  { id: O4, interpreterId: C, status: "withdrawn", updatedAt: T },
];

describe("bookingsClosedBy", () => {
  it("a new cancellation's saved booking ids", () => {
    const data = teamData({ at: T.toISOString(), recordedAt: T.toISOString(), bookedOfferIds: [O1] });
    assert.deepEqual(bookingsClosedBy(data, null, offerRows).map((b) => b.offerId), [O1]);
  });
  it("an older cancellation: the bookings cancelled at the cancellation's own time, one per position", () => {
    const data = teamData({ at: T.toISOString(), recordedAt: T.toISOString() });
    assert.deepEqual(bookingsClosedBy(data, null, offerRows), [
      { offerId: O1, interpreterId: A, position: 1 },
      { offerId: O2, interpreterId: B, position: 2 },
    ]);
  });
  it("older still, with no cancellation record: the job's cancelled-at time", () => {
    assert.deepEqual(bookingsClosedBy(teamData(undefined), T, offerRows).map((b) => b.offerId), [O1, O2]);
    assert.deepEqual(bookingsClosedBy(teamData(undefined), null, offerRows), []);
  });
});

/** A transaction stand-in: the request row it locks, the job's offers, and every update it records (with the SQL params). */
function fakeExec(row: Record<string, unknown>, offers: typeof offerRows) {
  const updates: { table: string; set: Record<string, unknown>; params: unknown[] }[] = [];
  const dialect = new PgDialect();
  const rowsFor = (t: Table) => (getTableName(t) === "requests" ? [row] : offers);
  const tx = {
    select: () => ({ from: (t: Table) => ({ where: () => Object.assign(Promise.resolve(rowsFor(t)), { for: async () => rowsFor(t), limit: async () => rowsFor(t) }) }) }),
    update: (t: Table) => ({
      set: (set: Record<string, unknown>) => ({
        where: (condition: unknown) => {
          updates.push({ table: getTableName(t), set, params: dialect.sqlToQuery(condition as never).params });
          return Object.assign(Promise.resolve([]), { returning: async () => [{ ...row, ...set }] });
        },
      }),
    }),
  };
  return { exec: { transaction: async (fn: (t: never) => unknown) => fn(tx as never) } as never, updates };
}

const cancelledRow = (data: Record<string, unknown>) => ({ id: REQ, status: "Cancelled", canceledAt: T, createdAt: new Date("2026-12-01T00:00:00Z"), data });

describe("restoreJobCore", () => {
  it("everyone still free: both bookings come back and the job is booked again", async () => {
    const { exec, updates } = fakeExec(cancelledRow(teamData({ at: T.toISOString(), recordedAt: T.toISOString(), bookedOfferIds: [O1, O2] })), offerRows);
    const result = await restoreJobCore(REQ, { now: NOW, isFree: async () => true }, exec);
    assert.equal(result.status, "restored");
    if (result.status !== "restored") return;
    assert.deepEqual(result.reinstated.map((r) => r.offerId), [O1, O2]);
    assert.deepEqual(result.opened, []);
    const offerUpdate = updates.find((u) => u.table === "offers");
    assert.equal(offerUpdate?.set.status, "accepted");
    assert.ok(offerUpdate?.params.includes(O1) && offerUpdate.params.includes(O2) && !offerUpdate.params.includes(O3) && !offerUpdate.params.includes(O4));
    const job = updates.find((u) => u.table === "requests")!.set;
    assert.equal(job.status, "booked");
    assert.equal(job.canceledAt, null);
    assert.equal(job.cancelReason, null);
    const data = job.data as Record<string, unknown>;
    assert.ok(!("cancellation" in data), "no longer cancelled");
    assert.deepEqual((data.restorations as { cancelledAt: string; reinstated: number; opened: number }[])[0], { at: NOW.toISOString(), cancelledAt: T.toISOString(), reinstated: 2, opened: 0 });
  });

  it("an interpreter who is no longer free: their position comes back open", async () => {
    const { exec, updates } = fakeExec(cancelledRow(teamData({ at: T.toISOString(), recordedAt: T.toISOString(), bookedOfferIds: [O1, O2] })), offerRows);
    const result = await restoreJobCore(REQ, { now: NOW, isFree: async (id) => id !== B }, exec);
    assert.ok(result.status === "restored");
    if (result.status !== "restored") return;
    assert.deepEqual(result.reinstated.map((r) => r.interpreterId), [A]);
    assert.deepEqual(result.opened, [{ position: 2, interpreterId: B, offerId: O2 }]);
    const offerUpdate = updates.find((u) => u.table === "offers");
    assert.ok(offerUpdate?.params.includes(O1) && !offerUpdate.params.includes(O2));
    const job = updates.find((u) => u.table === "requests")!.set;
    assert.equal(job.status, "Partially staffed");
    const data = job.data as { slots: { positionIndex: number; reservedBy: string | null }[]; position2InterpreterId: unknown; assignedInterpreterId: unknown };
    assert.equal(data.slots.find((s) => s.positionIndex === 2)?.reservedBy, null);
    assert.equal(data.slots.find((s) => s.positionIndex === 1)?.reservedBy, A);
    assert.equal(data.position2InterpreterId, null);
    assert.equal(data.assignedInterpreterId, A);
  });

  it("an older cancellation is matched by its time", async () => {
    const { exec } = fakeExec(cancelledRow(teamData({ at: T.toISOString(), recordedAt: T.toISOString() })), offerRows);
    const result = await restoreJobCore(REQ, { now: NOW, isFree: async () => true }, exec);
    assert.ok(result.status === "restored" && result.reinstated.map((r) => r.offerId).join() === [O1, O2].join());
  });

  it("nobody was booked: the job comes back unfilled", async () => {
    const data = { ...future, cancellation: { at: T.toISOString(), recordedAt: T.toISOString(), bookedOfferIds: [] } };
    const { exec, updates } = fakeExec(cancelledRow(data), []);
    const result = await restoreJobCore(REQ, { now: NOW, isFree: async () => true }, exec);
    assert.ok(result.status === "restored" && result.reinstated.length === 0);
    assert.equal(updates.find((u) => u.table === "requests")!.set.status, "Unfilled / draft");
    assert.ok(!updates.some((u) => u.table === "offers"));
  });

  it("drops staff's billable / not billable choice, so a later cancellation is judged afresh; any other billing status stays", async () => {
    const data = { ...future, cancellation: { at: T.toISOString(), recordedAt: T.toISOString(), bookedOfferIds: [] } };
    for (const status of ["cancelled_billable", "cancelled_not_billable"]) {
      const { exec, updates } = fakeExec({ ...cancelledRow(data), billingStatus: status }, []);
      await restoreJobCore(REQ, { now: NOW, isFree: async () => true }, exec);
      const set = updates.find((u) => u.table === "requests")!.set;
      assert.ok("billingStatus" in set && set.billingStatus === null, status);
    }
    const { exec, updates } = fakeExec({ ...cancelledRow(data), billingStatus: "completed" }, []);
    await restoreJobCore(REQ, { now: NOW, isFree: async () => true }, exec);
    assert.ok(!("billingStatus" in updates.find((u) => u.table === "requests")!.set));
  });

  it("refuses a job that is not cancelled, a void or return, and one that has already ended", async () => {
    const live = fakeExec({ ...cancelledRow(teamData(undefined)), status: "booked" }, offerRows);
    assert.deepEqual(await restoreJobCore(REQ, { now: NOW, isFree: async () => true }, live.exec), { status: "not_cancelled" });
    const voided = fakeExec(cancelledRow({ ...teamData(undefined), void: { kind: "duplicate", at: T.toISOString() } }), offerRows);
    assert.deepEqual(await restoreJobCore(REQ, { now: NOW, isFree: async () => true }, voided.exec), { status: "voided" });
    const ended = fakeExec(cancelledRow({ ...teamData(undefined), startsAt: "2026-12-01T17:00:00.000Z", endsAt: "2026-12-01T18:00:00.000Z" }), offerRows);
    assert.deepEqual(await restoreJobCore(REQ, { now: NOW, isFree: async () => true }, ended.exec), { status: "ended" });
    for (const f of [live, voided, ended]) assert.deepEqual(f.updates, []);
  });
});

describe("cancelJobCore saves which bookings it closed", () => {
  it("bookedOfferIds on the cancellation record", async () => {
    const live = [{ id: O1, interpreterId: A, status: "accepted" }, { id: O4, interpreterId: C, status: "pending" }];
    const { exec, updates } = fakeExec({ ...cancelledRow(teamData(undefined)), status: "booked" }, live as never);
    await cancelJobCore(REQ, { source: "staff", now: NOW }, exec);
    const job = updates.find((u) => u.table === "requests")!.set;
    assert.deepEqual((job.data as { cancellation: { bookedOfferIds: string[] } }).cancellation.bookedOfferIds, [O1]);
  });
});

describe("the Job restored email", () => {
  it("names the job by its date only: no client, address, SRN, notes or em dash", () => {
    const job = {
      id: REQ,
      title: "ODHH SRN #202787460 — Capitol Clinic",
      createdAt: new Date("2026-12-01T00:00:00Z"),
      data: {
        ...future,
        intake: { program: "wa_odhh", odhhSrn: "202787460" },
        details: { format: "In person", setting: "Medical", deafParticipant: "Jordan Q. Client", timeZone: "America/Los_Angeles" },
        onsite: { venue: "Capitol Clinic", address: "1115 Washington St SE, Olympia" },
        prepNotes: "Bring the cardiology packet",
      },
    };
    for (const hasLogin of [true, false]) {
      const email = interpreterAlertEmail("booking_restored", summarizeJob(job), hasLogin, "https://app.example/jobs/x");
      assert.match(email.subject, /^Job restored · /);
      assert.ok(email.text.includes("restored"));
      for (const body of [email.subject, email.html, email.text]) {
        for (const secret of ["Jordan Q. Client", "1115 Washington", "Capitol Clinic", "202787460", "cardiology"]) assert.ok(!body.includes(secret), `${secret} (login=${hasLogin})`);
        assert.ok(!body.includes("—"), "no em dash");
      }
    }
  });
});
