import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { install, renderWhere, reset, state } from "../availability/harness";
import type * as Page from "@/lib/availabilityShare/page";

/** What a share address answers. Everything that is not a live link looks the same, and a failure never shows part of a calendar. */

let page: typeof Page;
before(async () => {
  await install();
  page = await import("@/lib/availabilityShare/page");
});
beforeEach(reset);

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const LINKS = "availability_share_links";
const SECRET = "A".repeat(43);
const NOW = new Date("2027-01-11T15:00:00Z");
const EXPIRES = new Date("2027-02-05T00:00:00Z");
const pg = (code: string): Error => Object.assign(new Error("pg"), { code });
const live = (windowCount = 1) => {
  state.returning[LINKS] = [{ interpreterId: ME, expiresAt: EXPIRES, windowCount }];
  state.rows.interpreters = [{ name: "Sam R." }];
};
const calendarReads = () => state.ops.filter((op) => /offers|busy_blocks|availability_rules|availability_exceptions|personal_jobs/.test(op));

describe("loadSharePage", () => {
  it("shows a live link's open days with the name, zone and expiry, found by the hash", async () => {
    live();
    state.rows.availability_rules = [{ weekday: 1, startMinute: 540, endMinute: 600 }];
    const result = await page.loadSharePage(SECRET, NOW);
    assert.equal(result.kind, "ok");
    if (result.kind !== "ok") return;
    assert.deepEqual(Object.keys(result.view).sort(), ["days", "expiresAt", "name", "zone"]);
    assert.deepEqual([result.view.name, result.view.zone, result.view.expiresAt, result.view.days.length], ["Sam R.", "America/Los_Angeles", EXPIRES.toISOString(), 28]);
    assert.deepEqual(result.view.days[0].open, [{ start: 540, end: 600 }]);
    const sent = state.wheres.find((w) => w.table === LINKS);
    assert.ok(sent);
    assert.deepEqual((await renderWhere(sent.condition)).params, [createHash("sha256").update(SECRET).digest("hex")]);
    assert.ok(!JSON.stringify(result).includes(SECRET));
  });
  it("calls a malformed address missing without asking the database", async () => {
    for (const bad of ["", "abc", `${SECRET}.ics`, `${SECRET}x`, "../".padEnd(43, "a"), "A".repeat(42)]) {
      assert.deepEqual(await page.loadSharePage(bad, NOW), { kind: "missing" }, bad);
    }
    assert.deepEqual(state.ops, []);
  });
  it("calls an unknown, revoked or expired link missing, and a database without 0020 the same", async () => {
    state.returning[LINKS] = [];
    assert.deepEqual(await page.loadSharePage(SECRET, NOW), { kind: "missing" });
    reset();
    state.writeErrors[LINKS] = pg("42P01");
    assert.deepEqual(await page.loadSharePage(SECRET, NOW), { kind: "missing" });
    assert.deepEqual(calendarReads(), []);
  });
  it("says unavailable when the link cannot be checked", async () => {
    state.writeErrors[LINKS] = new Error("down");
    assert.deepEqual(await page.loadSharePage(SECRET, NOW), { kind: "unavailable" });
  });
  it("stops at the view limit without reading any calendar", async () => {
    live(61);
    assert.deepEqual(await page.loadSharePage(SECRET, NOW), { kind: "limited" });
    assert.deepEqual(calendarReads(), []);
  });
  it("is missing when the interpreter no longer exists", async () => {
    live();
    state.rows.interpreters = [];
    assert.deepEqual(await page.loadSharePage(SECRET, NOW), { kind: "missing" });
  });
  it("shows nothing when any calendar read fails, even for a missing table", async () => {
    for (const [table, error] of [["busy_blocks", new Error("down")], ["offers", pg("42P01")], ["interpreters", new Error("down")]] as [string, Error][]) {
      reset();
      live();
      state.errors[table] = error;
      assert.deepEqual(await page.loadSharePage(SECRET, NOW), { kind: "unavailable" }, table);
    }
  });
});
