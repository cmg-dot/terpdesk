import { describe, it } from "node:test";
import assert from "node:assert/strict";

/** The set-aside: a percentage the interpreter types, applied to collected income in whole cents; the year is the sum of its quarters. */

const load = async () => import("@/lib/summary/setAside");
const ERROR = "Enter a percentage from 0 to 100.";

describe("parseSetAside", () => {
  it("parsing", async () => {
    const { parseSetAside } = await load();
    for (const off of ["", "  "]) assert.deepEqual(parseSetAside(off), { ok: true, basisPoints: null, shown: "" });
    for (const t of ["25", "25%", " 25 % "]) assert.deepEqual(parseSetAside(t), { ok: true, basisPoints: 2500, shown: "25" }, t);
    assert.deepEqual(parseSetAside("22.5"), { ok: true, basisPoints: 2250, shown: "22.5" });
    assert.deepEqual(parseSetAside("22.50"), { ok: true, basisPoints: 2250, shown: "22.5" });
    assert.deepEqual(parseSetAside("0"), { ok: true, basisPoints: 0, shown: "0" });
    assert.deepEqual(parseSetAside("100"), { ok: true, basisPoints: 10000, shown: "100" });
    for (const bad of ["100.01", "-1", "abc", "12.345", "1e2", "25%%", "."]) assert.deepEqual(parseSetAside(bad), { ok: false, error: ERROR }, bad);
  });
  it("typing a decimal never flashes an error on the way", async () => {
    const { parseSetAside } = await load();
    assert.deepEqual(parseSetAside("22."), { ok: true, basisPoints: 2200, shown: "22" });
    assert.deepEqual(parseSetAside(".5"), { ok: true, basisPoints: 50, shown: "0.5" });
    assert.deepEqual(parseSetAside("0.5%"), { ok: true, basisPoints: 50, shown: "0.5" });
  });
});

describe("set-aside amounts", () => {
  it("whole cents, half up", async () => {
    const { setAsideCents } = await load();
    assert.equal(setAsideCents(420000, 2500), 105000);
    assert.equal(setAsideCents(1, 5000), 1);
    assert.equal(setAsideCents(333, 3333), 111);
    assert.equal(setAsideCents(0, 2500), 0);
    assert.equal(setAsideCents(12345, 10000), 12345);
  });
  it("year set-aside is the sum of the quarters", async () => {
    const { setAsideCents, yearSetAsideCents } = await load();
    assert.equal(setAsideCents(1001, 3333), 334);
    assert.equal(yearSetAsideCents([1001, 1001, 1001, 0], 3333), 1002);
    assert.equal(yearSetAsideCents([1, null, 0, 0], 2500), null);
  });
  it("the sentence", async () => {
    const { setAsideSentence } = await load();
    assert.equal(setAsideSentence("25", 420000, 2500), "25% of $4,200.00 collected = $1,050.00");
  });
});
