import { after, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PICKER_JOBS, PICKER_SIGNOFFS, pickerJob } from "./pickerFixtures";

(globalThis as { React?: typeof React }).React = React;

/**
 * The job picker's accessibility polish: where focus lands after Show more, the Clear filters tap target, a polite announcement of how
 * many jobs match, month formatters built once per zone, and a tap on the selected pill that changes nothing.
 */

before(() => {
  mock.module("next/navigation", { namedExports: { usePathname: () => "/my-work/invoices/new", useRouter: () => ({ refresh: () => undefined, push: () => undefined }) } });
});

const load = async () => import("@/lib/invoicing/jobPicker");
const view = async (over: Record<string, unknown> = {}) =>
  (await load()).pickerView({ jobs: PICKER_JOBS, signoffs: PICKER_SIGNOFFS, selected: [], query: "", signed: "all", pages: 1, ...over } as never);

describe("focus after Show more", () => {
  it("the first newly revealed job", async () => {
    const { firstRevealedJobId } = await load();
    assert.equal(firstRevealedJobId(await view({ pages: 2 }), 20), PICKER_JOBS[20].id);
    assert.equal(firstRevealedJobId(await view({ pages: 3 }), 40), PICKER_JOBS[40].id);
    assert.equal(firstRevealedJobId(await view({ pages: 1 }), 20), null, "nothing past the end");
  });
  it("the row's checkbox, or the row itself when the checkbox is disabled", async () => {
    const { revealFocusTarget } = await import("@/lib/focusTrap");
    const box = { tag: "input" } as unknown as HTMLElement;
    const row = (enabled: boolean) => ({ querySelector: (sel: string) => (enabled && sel === "input:not(:disabled)" ? box : null) }) as unknown as HTMLElement;
    assert.equal(revealFocusTarget(row(true)), box);
    const locked = row(false);
    assert.equal(revealFocusTarget(locked), locked);
    assert.equal(revealFocusTarget(null), null);
  });
});

describe("Clear filters and the announcement", () => {
  const filters = async (over: Record<string, unknown> = {}) => {
    const { DraftJobFilters } = await import("@/components/invoices/DraftJobFilters");
    return renderToStaticMarkup(React.createElement(DraftJobFilters, {
      query: "lee", signed: "all", counts: { all: 2, signed: 1, unsigned: 1 }, countLine: "0 of 100 jobs", announcement: "2 jobs match your search.",
      onQuery: () => undefined, onSigned: () => undefined, onClear: () => undefined, ...over,
    } as never));
  };
  it("Clear filters is a 44px tap target", async () => {
    assert.match(await filters(), /<button[^>]*class="[^"]*min-h-\[44px\][^"]*"[^>]*>Clear filters<\/button>/);
  });
  it("a polite status region carries the announcement", async () => {
    assert.match(await filters(), /<p[^>]*role="status"[^>]*aria-live="polite"[^>]*>2 jobs match your search\.<\/p>/);
    assert.match(await filters({ query: "", announcement: "" }), /<p[^>]*role="status"[^>]*aria-live="polite"[^>]*><\/p>/, "the region stays in the page, empty, so later text is announced");
  });
  it("what it says", async () => {
    const { resultsAnnouncement } = await load();
    assert.equal(resultsAnnouncement(await view({ query: "lee" }), "lee", "all"), "2 jobs match your search.");
    assert.equal(resultsAnnouncement(await view({ query: "Dr. Lee follow-up", signed: "signed" }), "Dr. Lee follow-up", "signed"), "1 job matches your search and filter.");
    assert.equal(resultsAnnouncement(await view({ signed: "unsigned" }), "", "unsigned"), "42 jobs match your filter. Showing 20.");
    assert.equal(resultsAnnouncement(await view({ query: "zzz" }), "zzz", "all"), "No jobs match your search.");
    assert.equal(resultsAnnouncement(await view(), "", "all"), "", "nothing to announce without a search or filter");
    assert.equal(resultsAnnouncement(await view({ query: "   " }), "   ", "all"), "");
  });
});

describe("month formatting", () => {
  const Real = Intl.DateTimeFormat;
  let built = 0;
  before(() => {
    const Counting = function (this: unknown, ...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
      built++;
      return new Real(...args);
    } as unknown as typeof Intl.DateTimeFormat;
    Object.assign(Counting, Real);
    Intl.DateTimeFormat = Counting;
  });
  after(() => {
    Intl.DateTimeFormat = Real;
  });
  it("formatters are built once per zone, not per keystroke", async () => {
    const tokyo = Array.from({ length: 40 }, (_, i) => ({ ...pickerJob(Date.UTC(2026, 10, 28 - (i % 25), 3, 0) - i * 60_000, 500 + i, i % 3 ? "Clinic visit" : "Dr. Lee follow-up"), timeZone: "Asia/Tokyo" }));
    built = 0;
    await view({ jobs: tokyo, pages: 2 });
    assert.ok(built <= 2, `first render builds at most 2 (${built})`);
    built = 0;
    for (const query of ["l", "le", "lee", "", "clinic"]) await view({ jobs: tokyo, query, pages: 2 });
    assert.equal(built, 0, "typing builds none");
  });
});

describe("the selected pill", () => {
  it("tapping the selected pill changes nothing", async () => {
    const { pickerChange } = await load();
    const s = { query: "", signed: "all" as const, pages: 2 };
    assert.equal(pickerChange(s, { signed: "all" }), s);
    assert.equal(pickerChange(s, { query: "" }), s);
    assert.equal(pickerChange(s, { query: "", signed: "all" }), s, "Clear filters on an already clear view keeps Show more");
    assert.deepEqual(pickerChange(s, { signed: "signed" }), { query: "", signed: "signed", pages: 1 });
    assert.deepEqual(pickerChange(s, { query: "lee" }), { query: "lee", signed: "all", pages: 1 });
  });
});
