import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, renderWhere, reset, state } from "../availability/harness";
import type * as View from "@/lib/availabilityShare/publicView";

/** What a shared page may know: open times, and nothing about why any other time is not open. */

let view: typeof View;
before(async () => {
  await install();
  view = await import("@/lib/availabilityShare/publicView");
});
beforeEach(reset);

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const PERSONAL = "interpreter_personal_jobs";
const LA = "America/Los_Angeles";
// Monday 2027-01-11, 7 AM Pacific.
const NOW = new Date("2027-01-11T15:00:00Z");
const at = (hour: number) => new Date(Date.UTC(2027, 0, 11, hour + 8));
const monday = { weekday: 1, startMinute: 540, endMinute: 1020 };
const booking = (reqData: unknown, reqStatus = "booked") => ({ requestId: "r-1", reqStatus, reqData, reqCreatedAt: NOW });
const hours = (open: { start: number; end: number }[]) => open.map((s) => `${s.start}-${s.end}`).join(",");
const firstDay = async (zone = LA, now = NOW) => (await view.readOpenDays(ME, zone, now))[0];
const SECRETS = ["Chemo appointment", "Acme Hospital", "Mrs Alvarez", "Medical", "Room 4", "accepted", "booked"];

describe("open days", () => {
  const ready = () => {
    state.rows.availability_rules = [monday];
    state.rows.offers = [booking({ startsAt: at(10).toISOString(), endsAt: at(11).toISOString(), client: "Acme Hospital", details: { setting: "Medical", location: "Room 4" } })];
    state.rows.busy_blocks = [{ startsAt: at(12), endsAt: at(13), title: "Chemo appointment" }];
    state.rows[PERSONAL] = [{ interpreterId: ME, startsAt: at(14), endsAt: at(15), label: "Mrs Alvarez" }];
  };

  it("takes a booking, busy time and a personal job out of the hours", async () => {
    ready();
    assert.equal(hours((await firstDay()).open), "540-600,660-720,780-840,900-1020");
  });
  it("covers 28 days, and says only the date, a label, the zone abbreviation and open spans", async () => {
    ready();
    const days = await view.readOpenDays(ME, LA, NOW);
    assert.equal(view.SHARE_WINDOW_DAYS, 28);
    assert.equal(days.length, 28);
    assert.deepEqual([days[0].date, days[0].label, days[0].tzAbbr, days[27].date], ["2027-01-11", "Mon, Jan 11", "PST", "2027-02-07"]);
    for (const day of days) assert.deepEqual(Object.keys(day).sort(), ["date", "label", "open", "tzAbbr"]);
    const text = JSON.stringify(days);
    for (const secret of SECRETS) assert.ok(!text.includes(secret), secret);
  });
  it("selects times only: no label, title or place column", async () => {
    ready();
    await view.readOpenDays(ME, LA, NOW);
    const fields = (table: string) => state.selects.filter((s) => s.table === table).map((s) => s.fields);
    assert.deepEqual(fields("busy_blocks"), [["startsAt", "endsAt"]]);
    assert.deepEqual(fields("offers"), [["requestId", "reqStatus", "reqData", "reqCreatedAt"]]);
    assert.deepEqual(fields("availability_rules"), [["weekday", "startMinute", "endMinute"]]);
    assert.deepEqual(fields("availability_exceptions"), [["onDate", "available", "startMinute", "endMinute"]]);
    assert.deepEqual(fields(PERSONAL), [["interpreterId", "startsAt", "endsAt"]]);
  });
  it("asks only for this interpreter's accepted offers, so a pending offer never blocks", async () => {
    ready();
    await view.readOpenDays(ME, LA, NOW);
    const sent = state.wheres.find((w) => w.table === "offers");
    assert.ok(sent);
    assert.deepEqual((await renderWhere(sent.condition)).params, [ME, "accepted"]);
  });
  it("ignores cancelled jobs", async () => {
    ready();
    for (const status of ["cancelled", "Canceled"]) {
      state.rows.offers = [booking({ startsAt: at(10).toISOString(), endsAt: at(11).toISOString() }, status)];
      assert.equal(hours((await firstDay()).open), "540-720,780-840,900-1020", status);
    }
  });
  it("shows a day off the same way as any day with nothing open", async () => {
    ready();
    state.rows.availability_exceptions = [{ onDate: "2027-01-11", available: false, startMinute: null, endMinute: null }];
    const day = await firstDay();
    assert.deepEqual([day.open, Object.keys(day).sort()], [[], ["date", "label", "open", "tzAbbr"]]);
  });
  it("counts days in the interpreter's zone", async () => {
    assert.equal((await firstDay("Asia/Tokyo", new Date("2027-01-10T20:00:00Z"))).date, "2027-01-11");
  });
});

describe("when something cannot be read, no day is returned", () => {
  const fails = () => assert.rejects(() => view.readOpenDays(ME, LA, NOW));

  it("any calendar read that fails", async () => {
    for (const table of ["availability_rules", "availability_exceptions", "busy_blocks", "offers", PERSONAL]) {
      reset();
      state.errors[table] = new Error(`${table} down`);
      await fails();
    }
  });
  it("a missing table other than personal jobs", async () => {
    for (const table of ["availability_rules", "busy_blocks", "offers"]) {
      reset();
      state.errors[table] = Object.assign(new Error("missing"), { code: "42P01" });
      await fails();
    }
  });
  it("but a database without personal jobs has none", async () => {
    state.rows.availability_rules = [monday];
    state.errors[PERSONAL] = Object.assign(new Error("missing"), { code: "42P01" });
    assert.equal(hours((await firstDay()).open), "540-1020");
  });
  it("an upcoming or undatable booking with an unreadable time", async () => {
    for (const data of [{ startsAt: "soon" }, { startsAt: "soon", endsAt: "later" }, { startsAt: "soon", endsAt: at(11).toISOString() }, { startsAt: at(11).toISOString(), endsAt: at(10).toISOString() }]) {
      reset();
      state.rows.offers = [booking(data)];
      await fails();
    }
  });
  it("an upcoming booking whose other time is mistyped into the past", async () => {
    for (const data of [{ startsAt: at(10).toISOString(), endsAt: "2026-01-11T19:00:00Z" }, { startsAt: "2026-01-11T18:00:00Z", endsAt: "2026-01-11T17:00:00Z", note: "both old" }]) {
      reset();
      state.rows.availability_rules = [monday];
      state.rows.offers = [booking(data)];
      if ("note" in data) assert.equal(hours((await firstDay()).open), "540-1020", "every time old: ignored");
      else await fails();
    }
  });
  it("but not one whose readable times are all more than 48 hours past", async () => {
    const past = "2027-01-08T10:00:00Z";
    for (const data of [{ startsAt: "soon", endsAt: past }, { startsAt: past, endsAt: "2027-01-08T09:00:00Z" }]) {
      reset();
      state.rows.availability_rules = [monday];
      state.rows.offers = [booking(data)];
      assert.equal(hours((await firstDay()).open), "540-1020", JSON.stringify(data));
    }
    reset();
    state.rows.offers = [booking({ startsAt: "soon", endsAt: "2027-01-10T10:00:00Z" })];
    await fails();
  });
});

describe("who the page is about", () => {
  it("is the display name and the profile's zone", async () => {
    state.rows.interpreters = [{ name: "Sam R." }];
    state.rows.interpreter_profiles = [{ timeZone: "Asia/Tokyo" }];
    assert.deepEqual(await view.readViewerIdentity(ME), { name: "Sam R.", zone: "Asia/Tokyo" });
    assert.deepEqual(state.selects.filter((s) => s.table === "interpreter_profiles").map((s) => s.fields), [["timeZone"]]);
  });
  it("defaults to Pacific, and is nobody when there is no such interpreter", async () => {
    state.rows.interpreters = [{ name: "Sam R." }];
    assert.equal((await view.readViewerIdentity(ME))?.zone, LA);
    reset();
    assert.equal(await view.readViewerIdentity(ME), null);
  });
  it("knows whether weekly hours are set", async () => {
    assert.equal(await view.hasWeeklyHours(ME), false);
    state.rows.availability_rules = [{ id: "r" }];
    assert.equal(await view.hasWeeklyHours(ME), true);
  });
});
