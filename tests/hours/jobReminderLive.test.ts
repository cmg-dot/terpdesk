import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import postgres from "postgres";
import type { DueReminder, ReminderBooking } from "@/lib/jobReminder";

/**
 * The job reminder's SQL on a real database (2026-12-14 hardening): the loader's pre-filter only ever keeps extra rows (it returns exactly what
 * the full rule picks from every booking), a start Postgres can't read never fails the query, and the claim is single-winner, waits for a
 * cancel holding the row and then refuses it, and refuses an offer that is no longer accepted. Runs only when TERPDESK_LOCAL_PG_ADMIN points
 * at a localhost Postgres admin database, on a throwaway copy of terpdesk_shots that is dropped afterwards. Never any other host.
 */

const ADMIN = process.env.TERPDESK_LOCAL_PG_ADMIN ?? "";
const host = (() => {
  try {
    return new URL(ADMIN).hostname;
  } catch {
    return "";
  }
})();
const enabled = ["localhost", "127.0.0.1"].includes(host);
const DB = "terpdesk_reminder_live_test";

const HOUR = 3_600_000;
const NOW = new Date("2031-03-10T18:00:00Z");
const NOW_LATE_MONTH = new Date("2031-03-30T18:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();
const T = NOW.getTime();

type Lib = typeof import("@/lib/jobReminder");

describe("job reminder SQL on a real database", { skip: enabled ? false : "set TERPDESK_LOCAL_PG_ADMIN to a localhost admin URL to run" }, () => {
  let admin: ReturnType<typeof postgres>;
  let c: ReturnType<typeof postgres>;
  let lib: Lib;
  let interpreterId = "";
  const ids: Record<string, { requestId: string; offerId: string }> = {};

  /** One request with one offer. Times are UTC instants; the timestamp columns hold them as UTC, as the app writes them. */
  async function seed(name: string, data: Record<string, unknown>, opts: { bookedMs?: number; offerStatus?: string; canceled?: boolean; status?: string } = {}) {
    const bookedAt = iso(opts.bookedMs ?? T - 10 * 24 * HOUR);
    const [r] = await c`insert into requests (title, status, data, created_at, canceled_at)
      values (${`Reminder test ${name}`}, ${opts.status ?? "booked"}, ${c.json(data as postgres.JSONValue)}, (${iso(T - 30 * 24 * HOUR)}::timestamptz at time zone 'UTC'),
        ${opts.canceled ? c`(now() at time zone 'UTC')` : null}) returning id`;
    const [o] = await c`insert into offers (request_id, interpreter_id, status, expires_at, created_at, updated_at)
      values (${r.id}, ${interpreterId}, ${opts.offerStatus ?? "accepted"}, (${iso(T + 40 * 24 * HOUR)}::timestamptz at time zone 'UTC'),
        (${iso(T - 20 * 24 * HOUR)}::timestamptz at time zone 'UTC'), (${bookedAt}::timestamptz at time zone 'UTC')) returning id`;
    ids[name] = { requestId: r.id, offerId: o.id };
  }

  /** Every accepted booking on the seeded requests, read without any pre-filter: what the full rule sees. */
  async function everyBooking(): Promise<ReminderBooking[]> {
    const requestIds = Object.values(ids).map((v) => v.requestId);
    const rows = await c`select o.id as offer_id, o.request_id, o.interpreter_id, r.status, r.data,
        (extract(epoch from o.updated_at) * 1000)::float8 as booked_ms, (extract(epoch from r.created_at) * 1000)::float8 as created_ms
      from offers o join requests r on r.id = o.request_id
      where o.status = 'accepted' and r.canceled_at is null and r.id in ${c(requestIds)}`;
    return rows.map((row) => ({
      offerId: row.offer_id, requestId: row.request_id, interpreterId: row.interpreter_id, status: row.status, data: row.data,
      bookedAt: new Date(Number(row.booked_ms)), requestCreatedAt: new Date(Number(row.created_ms)),
    }));
  }

  const seededOnly = (list: DueReminder[]) => {
    const requestIds = new Set(Object.values(ids).map((v) => v.requestId));
    return list.filter((d) => requestIds.has(d.requestId)).map((d) => d.offerId).sort();
  };
  const dueNames = (list: DueReminder[]) => {
    const byOffer = new Map(Object.entries(ids).map(([name, v]) => [v.offerId, name]));
    return list.map((d) => byOffer.get(d.offerId)).filter(Boolean).sort();
  };
  const itemFor = async (name: string, now = NOW): Promise<DueReminder> => {
    const found = (await lib.loadDueReminders(now)).find((d) => d.offerId === ids[name].offerId);
    assert.ok(found, `${name} is due`);
    return found;
  };
  const marker = async (name: string) => {
    const [row] = await c`select data->'jobReminderSent' as m from requests where id = ${ids[name].requestId}`;
    return row.m as Record<string, string> | null;
  };

  before(async () => {
    admin = postgres(ADMIN, { max: 1, onnotice: () => undefined });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.unsafe(`CREATE DATABASE ${DB} TEMPLATE terpdesk_shots`);
    const url = new URL(ADMIN);
    url.pathname = `/${DB}`;
    // The app's db module connects to the throwaway copy only.
    process.env.DATABASE_URL = url.toString();
    process.env.DATABASE_SSL = "disable";
    c = postgres(url.toString(), { max: 2, onnotice: () => undefined });
    [{ id: interpreterId }] = await c`select id from interpreters limit 1`;
    lib = await import("@/lib/jobReminder");

    await seed("zulu", { startsAt: iso(T + 23 * HOUR), endsAt: iso(T + 24 * HOUR), jobReminderSent: { "someone-else:2": "2031-01-01T00:00:00.000Z" } });
    await seed("offset", { startsAt: "2031-03-11T09:00:00-08:00", endsAt: "2031-03-11T10:00:00-08:00" });
    await seed("dateAndTimeOnly", { details: { date: "2031-03-11", startTime: "09:00", endTime: "10:00", timeZone: "America/Los_Angeles" } });
    await seed("customFirst", { customStartsAt: iso(T + 5 * HOUR), startsAt: iso(T + 40 * HOUR), endsAt: iso(T + 41 * HOUR) });
    await seed("dayThirtyOne", { startsAt: "2031-03-31T17:00:00Z", endsAt: "2031-03-31T18:00:00Z" });
    await seed("aprilThirtyOne", { startsAt: "2031-04-31T10:00:00Z" });
    await seed("noOffset", { startsAt: "2031-03-11T09:00:00", endsAt: "2031-03-11T10:00:00" });
    await seed("malformed", { startsAt: "soon" });
    await seed("numberStart", { customStartsAt: 12345, startsAt: iso(T + 3 * HOUR) });
    await seed("past", { startsAt: iso(T - 2 * HOUR) });
    await seed("tooFar", { startsAt: iso(T + 30 * HOUR) });
    await seed("moved", { startsAt: iso(T + 22 * HOUR) });
    await seed("reminded", { startsAt: iso(T + 21 * HOUR) });
    await seed("cancelled", { startsAt: iso(T + 20 * HOUR) }, { canceled: true, status: "Cancelled" });
    await seed("withdrawn", { startsAt: iso(T + 19 * HOUR) }, { offerStatus: "withdrawn" });
    await seed("lateAccept", { startsAt: iso(T + 18 * HOUR) }, { bookedMs: T - HOUR });
    // Review fixes: a year Postgres can't cast; state-email jobs keep their start only in data.schedule.
    await seed("yearZero", { startsAt: "0000-01-01T00:00:00Z" });
    await seed("stateForm", { schedule: { startsAt: iso(T + 17 * HOUR), endsAt: iso(T + 18 * HOUR) } });
    await seed("stateFormFar", { schedule: { startsAt: iso(T + 30 * HOUR) } });
    await seed("stateFormWithDateTime", { details: { date: "2031-03-12", startTime: "09:00" }, schedule: { startsAt: iso(T + 30 * HOUR) } });
    await seed("giveBack", { startsAt: iso(T + 16 * HOUR) });
    await seed("doubleRun", { startsAt: iso(T + 15 * HOUR) });
    // Markers keyed by the real interpreter: "moved" was reminded for another start, "reminded" for this one.
    await c`update requests set data = jsonb_set(data, '{jobReminderSent}', ${c.json({ [`${interpreterId}:1`]: iso(T + 5 * 24 * HOUR) })}) where id = ${ids.moved.requestId}`;
    await c`update requests set data = jsonb_set(data, '{jobReminderSent}', ${c.json({ [`${interpreterId}:1`]: iso(T + 21 * HOUR) })}) where id = ${ids.reminded.requestId}`;
  });

  after(async () => {
    if (lib) await (await import("@/db")).db.$client.end().catch(() => undefined);
    await c?.end();
    await admin?.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
    await admin?.end();
  });

  it("the pre-filter keeps exactly what the full rule picks from every booking, at two different times", async () => {
    for (const now of [NOW, NOW_LATE_MONTH]) {
      const loaded = await lib.loadDueReminders(now);
      assert.deepEqual(seededOnly(loaded), seededOnly(lib.findDueReminders(await everyBooking(), now)), now.toISOString());
    }
  });
  it("the pre-filter does filter: a past or too-far start is left in the database, an unknown one is kept for the JS rule", async () => {
    const loaded = new Set((await lib.loadBookings(NOW)).map((r) => r.offerId));
    for (const name of ["past", "tooFar", "stateFormFar"]) assert.equal(loaded.has(ids[name].offerId), false, name);
    // The 29th to 31st, year 0000, no offset, malformed, a number, or a date and time that come before data.schedule: unknown to SQL, so kept.
    for (const name of ["zulu", "offset", "dateAndTimeOnly", "noOffset", "dayThirtyOne", "aprilThirtyOne", "yearZero", "malformed", "numberStart", "lateAccept", "stateForm", "stateFormWithDateTime"]) {
      assert.equal(loaded.has(ids[name].offerId), true, name);
    }
  });
  it("who is due: an offset or date-and-time-only start counts; past, too far, reminded, cancelled, withdrawn and last-minute do not", async () => {
    // "noOffset" is read in the job's zone by JS (America/Los_Angeles by default); SQL leaves it to JS, so it is kept either way.
    assert.deepEqual(
      dueNames(await lib.loadDueReminders(NOW)),
      ["customFirst", "dateAndTimeOnly", "doubleRun", "giveBack", "moved", "noOffset", "offset", "stateForm", "zulu"].sort(),
    );
  });
  it("a start Postgres can't read (the 31st, April 31) never fails the query, and the 31st is still reminded", async () => {
    assert.deepEqual(dueNames(await lib.loadDueReminders(NOW_LATE_MONTH)), ["dayThirtyOne"]);
  });
  it("the loader leaves the saved state email out of the data it reads", async () => {
    await c`update requests set data = data || ${c.json({ source: { rawContent: "the whole state email" } })} where id = ${ids.zulu.requestId}`;
    const rows = await lib.loadBookings(NOW);
    const zulu = rows.find((r) => r.offerId === ids.zulu.offerId);
    assert.ok(zulu, "zulu is loaded");
    assert.ok(!JSON.stringify(zulu.data).includes("the whole state email"));
    assert.ok(JSON.stringify(zulu.data).includes("startsAt"), "the rest of the data is kept");
  });
  it("two claims at once: exactly one wins; release removes only that key", async () => {
    const item = await itemFor("zulu");
    const results = await Promise.all([lib.claimReminder(item), lib.claimReminder(item)]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal((await marker("zulu"))?.[item.key], item.startsAt);
    await lib.releaseReminder(item);
    assert.deepEqual(await marker("zulu"), { "someone-else:2": "2031-01-01T00:00:00.000Z" });
  });
  it("the claim returns the fresh row for the re-check", async () => {
    const item = await itemFor("offset");
    const job = await lib.claimReminder(item);
    assert.ok(job);
    assert.equal(job.title, "Reminder test offset");
    assert.equal(lib.stillDue(job, item, NOW), true);
    await lib.releaseReminder(item);
  });
  it("a claim waiting behind a cancel that holds the row gets nothing once the cancel commits", async () => {
    const item = await itemFor("customFirst");
    let claim: Promise<unknown> | undefined;
    let settledEarly = false;
    await c.begin(async (tx) => {
      await tx`update requests set canceled_at = (now() at time zone 'UTC'), status = 'Cancelled' where id = ${item.requestId}`;
      await tx`update offers set status = 'cancelled' where id = ${item.offerId}`;
      claim = lib.claimReminder(item).then((v) => {
        settledEarly = true;
        return v;
      });
      await new Promise((resolve) => setTimeout(resolve, 400));
      assert.equal(settledEarly, false, "the claim waits for the cancel's row lock");
    });
    assert.equal(await claim, null);
    assert.equal((await marker("customFirst"))?.[item.key], undefined);
  });
  it("a give-back that holds the row and only changes the offer: the claim gets nothing and leaves no marker (review fix)", async () => {
    const item = await itemFor("giveBack");
    let claim: Promise<unknown> | undefined;
    await c.begin(async (tx) => {
      await tx`select id from requests where id = ${item.requestId} for update`;
      await tx`update requests set status = 'Needs replacement' where id = ${item.requestId}`;
      await tx`update offers set status = 'returned' where id = ${item.offerId}`;
      claim = lib.claimReminder(item);
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    assert.equal(await claim, null);
    assert.equal((await marker("giveBack"))?.[item.key], undefined);
  });
  it("a release only gives back its own claim, never another run's marker for a newer start (review fix)", async () => {
    const item = await itemFor("doubleRun");
    assert.ok(await lib.claimReminder(item));
    // Another run, which saw the job at a newer time, claimed and sent for that time.
    const newer = iso(T + 15 * HOUR + 30 * 60_000);
    await c`update requests set data = jsonb_set(data, '{jobReminderSent}', ${c.json({ [item.key]: newer })}) where id = ${item.requestId}`;
    await lib.releaseReminder(item);
    assert.equal((await marker("doubleRun"))?.[item.key], newer);
  });
  it("an offer withdrawn after the list was loaded can't be claimed", async () => {
    const item = await itemFor("dateAndTimeOnly");
    await c`update offers set status = 'withdrawn' where id = ${item.offerId}`;
    assert.equal(await lib.claimReminder(item), null);
  });
});
