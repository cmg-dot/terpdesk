import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ReminderBooking } from "@/lib/jobReminder";

/** Who is due a 24-hour reminder: booked, starting within the next 24 hours, booked at least 24 hours ahead, not yet reminded, one per position. */

const NOW = new Date("2026-12-11T18:00:00Z");
const HOUR = 3_600_000;
const at = (ms: number) => new Date(ms).toISOString();
const START = Date.parse("2026-12-12T17:00:00Z"); // 23 h after NOW

const booking = (over: Partial<ReminderBooking> & { startMs?: number } = {}): ReminderBooking => {
  const { startMs = START, ...rest } = over;
  return {
    offerId: "offer-a", requestId: "req-1", interpreterId: "interp-1", status: "booked",
    bookedAt: new Date("2026-12-01T00:00:00Z"), requestCreatedAt: new Date("2026-11-30T00:00:00Z"),
    data: { startsAt: at(startMs), endsAt: at(startMs + 2 * HOUR) },
    ...rest,
  };
};
const due = async (rows: ReminderBooking[], now = NOW) => (await import("@/lib/jobReminder")).findDueReminders(rows, now);

describe("findDueReminders", () => {
  it("a job 23 h away is due", async () => {
    assert.deepEqual(await due([booking()]), [{ requestId: "req-1", offerId: "offer-a", interpreterId: "interp-1", position: 1, key: "interp-1:1", startsAt: "2026-12-12T17:00:00.000Z" }]);
  });
  it("outside the window", async () => {
    assert.equal((await due([booking({ startMs: NOW.getTime() + 25 * HOUR })])).length, 0, "25 h away");
    assert.equal((await due([booking({ startMs: NOW.getTime() - 60_000 })])).length, 0, "started a minute ago");
    assert.equal((await due([booking({ startMs: NOW.getTime() })])).length, 0, "starting this instant");
    assert.equal((await due([booking({ startMs: NOW.getTime() + 60_000 })])).length, 1, "starting in a minute");
    assert.equal((await due([booking({ startMs: NOW.getTime() + 24 * HOUR })])).length, 1, "exactly 24 h away");
  });
  it("a last-minute booking is skipped", async () => {
    assert.equal((await due([booking({ bookedAt: new Date(START - 23 * HOUR) })])).length, 0);
    assert.equal((await due([booking({ bookedAt: new Date(START - 24 * HOUR) })])).length, 1, "exactly 24 h ahead counts");
  });
  it("the booked time is when the offer was accepted (offers.updated_at), not when it was sent (owner, 2026-12-14)", async () => {
    // Sent three days ahead, accepted three hours before the start: the booking confirmation just went out, so no reminder.
    assert.equal((await due([booking({ bookedAt: new Date(START - 3 * HOUR) })])).length, 0);
  });
  it("already reminded is skipped", async () => {
    const data = { startsAt: at(START), endsAt: at(START + HOUR), jobReminderSent: { "interp-1:1": at(START) } };
    assert.equal((await due([booking({ data })])).length, 0);
  });
  it("a job moved after its reminder is reminded again for the new time", async () => {
    const moved = { startsAt: at(START), endsAt: at(START + HOUR), jobReminderSent: { "interp-1:1": at(START + 5 * 24 * HOUR) } };
    assert.deepEqual((await due([booking({ data: moved })])).map((r) => r.key), ["interp-1:1"], "reminded for another start: due again");
  });
  it("cancelled, draft or voided is skipped", async () => {
    assert.equal((await due([booking({ status: "cancelled" })])).length, 0);
    assert.equal((await due([booking({ status: "draft" })])).length, 0);
    assert.equal((await due([booking({ data: { startsAt: at(START), endsAt: at(START + HOUR), void: { reason: "client_cancelled" } } })])).length, 0);
  });
  it("unreadable times are skipped, not thrown", async () => {
    assert.equal((await due([booking({ data: {} })])).length, 0, "no times: falls back to the request's creation, in the past");
    assert.equal((await due([booking({ data: { startsAt: "not a date" } })])).length, 0);
    assert.equal((await due([booking({ data: null })])).length, 0);
  });
  it("a team job reminds each position", async () => {
    const data = { startsAt: at(START), endsAt: at(START + HOUR), offerPositions: { "offer-a": 1, "offer-b": 2 }, jobReminderSent: { "interp-1:1": at(START) } };
    const rows = [booking({ data }), booking({ offerId: "offer-b", interpreterId: "interp-2", data })];
    assert.deepEqual((await due(rows)).map((r) => r.key), ["interp-2:2"], "position 1 already reminded does not block position 2");
    const fresh = { ...data, jobReminderSent: {} };
    assert.deepEqual((await due([booking({ data: fresh }), booking({ offerId: "offer-b", interpreterId: "interp-2", data: fresh })])).map((r) => r.key), ["interp-1:1", "interp-2:2"]);
  });
  it("the same offer twice counts once, soonest first", async () => {
    const later = booking({ offerId: "offer-z", requestId: "req-2", startMs: START + 30 * 60_000 });
    assert.deepEqual((await due([later, booking(), booking()])).map((r) => r.offerId), ["offer-a", "offer-z"]);
  });
});

describe("stillDue: the claimed row, re-checked just before sending", () => {
  const item = { requestId: "req-1", offerId: "offer-a", interpreterId: "interp-1", position: 1, key: "interp-1:1", startsAt: at(START) };
  const job = (over: { status?: string; data?: unknown } = {}) => ({
    title: "Follow-up", status: over.status ?? "booked", createdAt: new Date("2026-11-30T00:00:00Z"),
    data: over.data ?? { startsAt: at(START), endsAt: at(START + HOUR), jobReminderSent: { "interp-1:1": at(START) } },
  });
  const stillDue = async (j: ReturnType<typeof job>, now = NOW) => (await import("@/lib/jobReminder")).stillDue(j, item, now);
  it("the same booking, still ahead, is still due (the marker it just claimed does not count against it)", async () => {
    assert.equal(await stillDue(job()), true);
  });
  it("cancelled, draft or voided since the list was loaded is not", async () => {
    assert.equal(await stillDue(job({ status: "Cancelled" })), false);
    assert.equal(await stillDue(job({ status: "draft" })), false);
    assert.equal(await stillDue(job({ data: { startsAt: at(START), endsAt: at(START + HOUR), void: { reason: "client_cancelled" } } })), false);
  });
  it("a start moved since the list was loaded, or already passed, is not", async () => {
    assert.equal(await stillDue(job({ data: { startsAt: at(START + HOUR), endsAt: at(START + 2 * HOUR) } })), false);
    assert.equal(await stillDue(job(), new Date(START + 60_000)), false);
    assert.equal(await stillDue(job({ data: { startsAt: "not a date" } })), false);
  });
});
