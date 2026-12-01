import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { agency, install, renderWhere, reset, state } from "./harness";

/**
 * Staffing asks about the whole roster at once. With two or more database ids the facts are read in bulk: the same answers as asking
 * about each person, with a number of queries that does not grow with the roster. The stub returns every row it is given, so these
 * rows carry the interpreter they belong to and the code has to sort them out.
 */

type FitStatus = "available" | "unavailable" | "outside_hours" | "not_provided" | "not_shared";
interface Job { interpreterIds: string[]; jobStartsAtUtc: string; jobEndsAtUtc: string; jobTimeZone?: string; excludeRequestId?: string }
let fitForJob: (job: Job) => Promise<Record<string, FitStatus>>;

before(async () => {
  await install();
  fitForJob = ((await import("@/app/actions/interpreterFit")) as unknown as { getInterpretersFitForJob: typeof fitForJob }).getInterpretersFitForJob;
});
beforeEach(() => {
  reset();
  state.session = agency();
});

const person = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const THIS_JOB = "6908c616-3ea4-477d-ad5c-b0b0cdf643b3";
const OTHER_JOB = "7a08c616-3ea4-477d-ad5c-b0b0cdf643b4";
// Monday 2026-12-07, 9:00 to 10:00 in Pacific time.
const START = "2026-12-07T17:00:00.000Z";
const END = "2026-12-07T18:00:00.000Z";
const job = (ids: string[], over: Partial<Job> = {}): Job => ({ interpreterIds: ids, jobStartsAtUtc: START, jobEndsAtUtc: END, ...over });
const PERSONAL = "interpreter_personal_jobs";
const roster = (...ids: string[]) => ids.map((interpreterId) => ({ interpreterId }));
const shares = (...ids: string[]) => ids.map((interpreterId) => ({ interpreterId, enabled: true }));
const rule = (interpreterId: string, startMinute = 540, endMinute = 1020, weekday = 1) => ({ interpreterId, weekday, startMinute, endMinute });
const booking = (interpreterId: string, requestId = OTHER_JOB, reqStatus = "booked") => ({ interpreterId, requestId, reqStatus, reqData: { startsAt: START, endsAt: END }, reqCreatedAt: new Date(START) });
const selects = () => state.ops.filter((op) => op.startsWith("select:"));
const asked = async (table: string): Promise<unknown[]> => {
  const all = await Promise.all(state.wheres.filter((w) => w.table === table).map((w) => renderWhere(w.condition)));
  return all.flatMap((w) => w.params);
};

describe("the whole roster at once", () => {
  it("gives each person the answer their own facts call for", async () => {
    const [booked, busy, personal, unshared, switchedOff, noHours, free, early, closed, window, offRoster, onThisJob, cancelled, eastern] = Array.from({ length: 14 }, (_, i) => person(i + 1));
    const everyone = [booked, busy, personal, unshared, switchedOff, noHours, free, early, closed, window, offRoster, onThisJob, cancelled, eastern];
    state.rows.agency_interpreters = roster(...everyone.filter((id) => id !== offRoster));
    state.rows.offers = [booking(booked), booking(onThisJob, THIS_JOB), booking(cancelled, OTHER_JOB, "cancelled")];
    state.rows.busy_blocks = [{ interpreterId: busy }];
    state.rows[PERSONAL] = [{ interpreterId: personal }];
    state.rows.availability_shares = [...shares(booked, busy, personal, noHours, free, early, closed, window, offRoster, onThisJob, cancelled, eastern), { interpreterId: switchedOff, enabled: false }];
    state.rows.interpreter_profiles = [{ interpreterId: eastern, timeZone: "America/New_York" }];
    state.rows.availability_exceptions = [
      { interpreterId: closed, onDate: "2026-12-07", available: false },
      { interpreterId: window, onDate: "2026-12-07", available: true, startMinute: 540, endMinute: 600 },
    ];
    state.rows.availability_rules = [rule(free), rule(early, 0, 480), rule(closed), rule(onThisJob), rule(cancelled), rule(eastern, 540, 660), rule(noHours, 540, 1020, 2), rule(offRoster)];
    assert.deepEqual(await fitForJob(job(everyone, { excludeRequestId: THIS_JOB })), {
      [booked]: "unavailable", [busy]: "unavailable", [personal]: "unavailable", [unshared]: "not_shared", [switchedOff]: "not_shared",
      [noHours]: "not_provided", [free]: "available", [early]: "outside_hours", [closed]: "outside_hours", [window]: "available",
      [offRoster]: "not_shared", [onThisJob]: "available", [cancelled]: "available", [eastern]: "outside_hours",
    });
  });

  it("asks the database the same number of questions for 3 people as for 175, at most nine", async () => {
    const ask = async (count: number): Promise<string[]> => {
      reset();
      state.session = agency();
      const ids = Array.from({ length: count }, (_, i) => person(i + 1));
      state.rows.agency_interpreters = roster(...ids);
      state.rows.availability_shares = shares(...ids);
      state.rows.availability_rules = ids.map((id) => rule(id));
      const result = await fitForJob(job(ids));
      assert.equal(Object.values(result).filter((fit) => fit === "available").length, count);
      return selects().sort();
    };
    const few = await ask(3);
    assert.deepEqual(await ask(175), few);
    assert.ok(few.length <= 9, few.join(", "));
    assert.equal(new Set(few).size, few.length, "each table is read once");
  });

  it("keeps the caller's order, and answers a repeated id once", async () => {
    const [a, b] = [person(2), person(1)];
    state.rows.agency_interpreters = roster(a, b);
    assert.deepEqual(Object.keys(await fitForJob(job([a, b, a]))), [a, b]);
  });

  it("matches a dated exception against each person's own local date", async () => {
    const [west, east] = [person(1), person(2)];
    state.rows.agency_interpreters = roster(west, east);
    state.rows.availability_shares = shares(west, east);
    // At 17:00 UTC on the 7th it is already the 8th in Tokyo (UTC+9).
    state.rows.interpreter_profiles = [{ interpreterId: east, timeZone: "Asia/Tokyo" }];
    state.rows.availability_exceptions = [
      { interpreterId: west, onDate: "2026-12-08", available: false },
      { interpreterId: east, onDate: "2026-12-08", available: true },
    ];
    state.rows.availability_rules = [rule(west)];
    assert.deepEqual(await fitForJob(job([west, east])), { [west]: "available", [east]: "available" });
    assert.deepEqual((await asked("availability_exceptions")).filter((p) => /^\d{4}-/.test(String(p))).sort(), ["2026-12-07", "2026-12-08"]);
  });

  it("counts availability saved under the demo placeholder id of a demo interpreter", async () => {
    const [dale, other] = [person(1), person(2)];
    state.rows.interpreters = [{ id: dale, email: "dale.fictional@example.com" }];
    state.rows.agency_interpreters = roster(dale, other);
    state.rows.availability_shares = shares("terp-1");
    state.rows.availability_rules = [rule("terp-1")];
    assert.deepEqual(await fitForJob(job([dale, other])), { [dale]: "available", [other]: "not_shared" });
    state.rows.busy_blocks = [{ interpreterId: "terp-1" }];
    assert.equal((await fitForJob(job([dale, other])))[dale], "unavailable");
  });

  it("answers demo placeholder ids beside database ids", async () => {
    const [a, b] = [person(1), person(2)];
    state.rows.agency_interpreters = roster(a, b);
    assert.deepEqual(await fitForJob(job([a, "terp-9", b])), { [a]: "not_shared", "terp-9": "not_shared", [b]: "not_shared" });
  });

  it("treats a booking whose times cannot be read as a clash, for that person only", async () => {
    const [broken, fine] = [person(1), person(2)];
    state.rows.agency_interpreters = roster(broken, fine);
    state.rows.offers = [{ interpreterId: broken, requestId: OTHER_JOB, reqStatus: "booked", reqData: {}, reqCreatedAt: "not a date" }];
    assert.deepEqual(await fitForJob(job([broken, fine])), { [broken]: "unavailable", [fine]: "not_shared" });
  });
});

describe("what is not read", () => {
  const [member, clashing, silent, stranger] = [person(1), person(2), person(3), person(4)];

  it("nobody off the roster has any calendar asked about", async () => {
    state.rows.agency_interpreters = roster(member);
    state.rows.availability_shares = shares(member);
    state.rows.availability_rules = [rule(member)];
    await fitForJob(job([member, stranger]));
    for (const table of ["offers", "busy_blocks", PERSONAL, "availability_shares", "interpreter_profiles", "availability_exceptions", "availability_rules"]) {
      const params = await asked(table);
      assert.ok(params.includes(member), `${table} is asked about the roster member`);
      assert.ok(!params.includes(stranger), `${table} is not asked about the stranger`);
    }
    reset();
    state.session = agency();
    assert.deepEqual(await fitForJob(job([member, stranger])), { [member]: "not_shared", [stranger]: "not_shared" });
    assert.ok(!state.ops.some((op) => /offers|busy_blocks|personal_jobs|availability/.test(op)), "an empty roster reads no calendar");
  });

  it("sharing is not asked for someone with a clash, nor hours for someone who does not share", async () => {
    state.rows.agency_interpreters = roster(member, clashing, silent);
    state.rows.busy_blocks = [{ interpreterId: clashing }];
    state.rows.availability_shares = shares(member);
    await fitForJob(job([member, clashing, silent]));
    assert.ok(!(await asked("availability_shares")).includes(clashing));
    for (const table of ["interpreter_profiles", "availability_exceptions", "availability_rules"]) {
      const params = await asked(table);
      assert.ok(!params.includes(clashing) && !params.includes(silent), table);
    }
  });

  it("someone with a dated exception needs no weekly hours", async () => {
    state.rows.agency_interpreters = roster(member, silent);
    state.rows.availability_shares = shares(member, silent);
    state.rows.availability_exceptions = [member, silent].map((interpreterId) => ({ interpreterId, onDate: "2026-12-07", available: false }));
    await fitForJob(job([member, silent]));
    assert.ok(!state.ops.includes("select:availability_rules"));
  });
});

describe("when something cannot be read", () => {
  const ids = [person(1), person(2)];
  const ready = () => {
    state.rows.agency_interpreters = roster(...ids);
    state.rows.availability_shares = shares(...ids);
    state.rows.availability_rules = ids.map((id) => rule(id));
  };

  it("a database without personal jobs (before 0014) still answers in bulk", async () => {
    ready();
    state.errors[PERSONAL] = Object.assign(new Error("missing"), { code: "42P01" });
    assert.deepEqual(await fitForJob(job(ids)), { [ids[0]]: "available", [ids[1]]: "available" });
    assert.equal(selects().filter((op) => op === "select:busy_blocks").length, 1);
  });

  it("a bulk read that fails once is asked again person by person", async () => {
    ready();
    state.failOnce.add("availability_shares");
    assert.deepEqual(await fitForJob(job(ids)), { [ids[0]]: "available", [ids[1]]: "available" });
    assert.ok(selects().filter((op) => op === "select:availability_shares").length >= 3, "one bulk try, then one per person");
  });

  it("a calendar that stays unreadable shows unavailable, never free", async () => {
    for (const table of ["offers", "busy_blocks", PERSONAL, "availability_shares", "agency_interpreters"]) {
      reset();
      state.session = agency();
      ready();
      state.failAlways.add(table);
      assert.deepEqual(await fitForJob(job(ids)), { [ids[0]]: "unavailable", [ids[1]]: "unavailable" }, table);
    }
  });
});
