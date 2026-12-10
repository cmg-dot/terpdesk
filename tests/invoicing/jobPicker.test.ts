import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PICKER_JOBS, PICKER_SIGNOFFS, pickerJob as at } from "./pickerFixtures";

/** The New invoice picker's rules: search, the signed-off filter, month headings in the job's own zone, pages of 20 that never hide a ticked job. */

const load = async () => import("@/lib/invoicing/jobPicker");
const view = async (over: Record<string, unknown> = {}) =>
  (await load()).pickerView({ jobs: PICKER_JOBS, signoffs: PICKER_SIGNOFFS, selected: [], query: "", signed: "all", pages: 1, ...over } as never);

describe("pickerView", () => {
  it("pages of 20", async () => {
    const one = await view();
    assert.deepEqual([one.shown, one.left], [20, 25]);
    assert.deepEqual(one.groups.map((g) => [g.key, g.jobs.length]), [["2026-11", 15], ["2026-10", 5]]);
    assert.deepEqual(one.groups.map((g) => g.heading), ["November 2026", "October 2026"]);
    const two = await view({ pages: 2 });
    assert.deepEqual([two.shown, two.left], [40, 5]);
    const three = await view({ pages: 3 });
    assert.deepEqual([three.shown, three.left], [45, 0]);
  });
  it("search matches label or setting", async () => {
    assert.equal((await view({ query: "lee" })).matching, 2);
    assert.equal((await view({ query: "  LEE  " })).matching, 2);
    assert.equal((await view({ query: "medical lee" })).matching, 2);
    const none = await view({ query: "zzz" });
    assert.deepEqual([none.matching, none.groups, none.left], [0, [], 0]);
  });
  it("signed filter and counts follow the search", async () => {
    assert.deepEqual((await view()).counts, { all: 45, signed: 3, unsigned: 42 });
    assert.equal((await view({ signed: "signed" })).matching, 3);
    assert.equal((await view({ signed: "unsigned" })).matching, 42);
    assert.deepEqual((await view({ query: "lee" })).counts, { all: 2, signed: 1, unsigned: 1 });
  });
  it("a ticked job beyond the page stays visible", async () => {
    const v = await view({ selected: [PICKER_JOBS[30].id] });
    assert.deepEqual([v.shown, v.left], [31, 14]);
    assert.ok(v.groups.flatMap((g) => g.jobs).some((j) => j.id === PICKER_JOBS[30].id));
  });
  it("ticked jobs hidden by search are counted", async () => {
    const selected = [0, 3, 7].map((n) => PICKER_JOBS[n].id);
    assert.equal((await view({ selected, query: "lee" })).hiddenTicked, 1);
    assert.equal((await view({ selected: [...selected, "job-gone"], query: "lee" })).hiddenTicked, 1);
    assert.equal((await view({ selected })).hiddenTicked, 0);
  });
  it("month uses the job's time zone", async () => {
    const lateOct31 = at(Date.parse("2026-11-01T06:30:00Z"), 99, "");
    const v = await view({ jobs: [lateOct31] });
    assert.deepEqual(v.groups.map((g) => [g.key, g.heading]), [["2026-10", "October 2026"]]);
  });
  it("jobs in different zones across a month end never share a group key", async () => {
    // Newest first by UTC: Pacific 06:30Z Nov 1 is October there, Eastern 05:00Z Nov 1 is November, then an older October job.
    const eastern = { ...at(Date.parse("2026-11-01T05:00:00Z"), 98, ""), timeZone: "America/New_York" };
    const jobs = [at(Date.parse("2026-11-01T06:30:00Z"), 99, ""), eastern, at(Date.parse("2026-10-20T19:00:00Z"), 97, "")];
    const v = await view({ jobs });
    assert.deepEqual(v.groups.map((g) => g.heading), ["October 2026", "November 2026", "October 2026"]);
    assert.equal(new Set(v.groups.map((g) => g.key)).size, 3, v.groups.map((g) => g.key).join(","));
    assert.equal(v.groups[0].key, "2026-10", "the first group of a month keeps the plain key");
  });
  it("hiddenNote wording", async () => {
    const { hiddenNote } = await load();
    assert.equal(hiddenNote(0, "lee", "all"), "");
    assert.equal(hiddenNote(1, "lee", "all"), ", 1 hidden by your search");
    assert.equal(hiddenNote(2, "", "signed"), ", 2 hidden by your filter");
    assert.equal(hiddenNote(1, "x", "unsigned"), ", 1 hidden by your search and filter");
    assert.equal(hiddenNote(1, "   ", "signed"), ", 1 hidden by your filter");
  });
});
