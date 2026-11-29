import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { expenseLinesCsv, expenseSummaryCsv } from "@/lib/expenseCsv";
import { DEFAULT_EXPENSE_FILTERS, applyExpenseFilters, expenseExportHref, parseExpenseExportQuery } from "@/lib/expenseFilters";
import type { ExpenseFilters } from "@/lib/expenseFilters";
import { emptyExpenseForm, expenseFormValues, relatedJobChoices, summarizeYear, taxYears, withinWindow } from "@/lib/expenses";
import type { ExpenseView, RelatedJob, TaxMiles } from "@/lib/expenses";
import { parseCents, parseExpense, parseLink } from "@/lib/validation/expense";

/** The Expenses logic: money, validation, the related-job window, the tax year's sums, filters, the export address and both CSVs. All pure. */

const JOB = "11111111-1111-4111-8111-111111111111";
const REQ = "22222222-2222-4222-8222-222222222222";
const expense = (i: number, over: Partial<ExpenseView> = {}): ExpenseView => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, spentOn: "2026-03-10", category: "parking_tolls", amountCents: 100,
  description: `Garage ${i}`, link: "", createdAt: `2026-03-10T00:00:${String(i % 60).padStart(2, "0")}.000Z`, ...over,
});
const jobs: RelatedJob[] = [
  { key: `job:${JOB}`, kind: "personal", date: "2026-03-10", title: "Private Client Visit" },
  { key: `request:${REQ}`, kind: "agency", date: "2026-03-17", title: "Secret Client Clinic" },
];
const miles: TaxMiles = {
  agency: { status: "ok", approved: [{ date: "2026-01-01", miles: 30.5 }, { date: "2025-12-31", miles: 8 }, { date: "2026-06-01", miles: 0.1 }, { date: "2026-06-02", miles: 0.2 }], pending: [{ date: "2026-02-02", miles: 12 }, { date: "2025-02-02", miles: 3 }] },
  personal: { status: "ok", items: [{ date: "2026-11-20", miles: 20 }, { date: "2025-12-31", miles: 7.5 }] },
};
const NOW = new Date("2026-11-29T20:00:00Z");

describe("money", () => {
  it("reads dollars as whole cents without floating-point drift", () => {
    assert.equal(parseCents("18"), 1800);
    assert.equal(parseCents("18.5"), 1850);
    assert.equal(parseCents(" $1,250.05 "), 125005);
    assert.equal(parseCents(".75"), 75);
    assert.equal(parseCents("0.29"), 29, "29, not 28.999999999999996");
    assert.equal(parseCents("1.15"), 115);
    assert.equal(parseCents("0.01"), 1);
    assert.equal(parseCents("100000"), 10_000_000);
    assert.equal(parseCents("100,000.00"), 10_000_000);
  });
  it("refuses anything else: zero, negative, three decimals, over the cap, loose commas, words", () => {
    for (const bad of ["", "0", "0.00", "-5", "1.234", "100000.01", "12,34", "1,2345", "abc", "1e3", "$", ".", "5.", 12, null, undefined]) assert.equal(parseCents(bad), null, String(bad));
  });
});

describe("parseExpense", () => {
  const ok = { spentOn: "2026-11-20", category: "equipment", amount: "49.99", description: " Headset ", link: "" };
  it("accepts a complete expense, with or without a related job", () => {
    const bare = parseExpense(ok, NOW);
    assert.ok(bare.ok);
    if (bare.ok) assert.deepEqual(bare.data, { spentOn: "2026-11-20", category: "equipment", amountCents: 4999, description: "Headset", personalJobId: null, requestId: null });
    const personal = parseExpense({ ...ok, link: `job:${JOB}` }, NOW);
    assert.ok(personal.ok && personal.data.personalJobId === JOB && personal.data.requestId === null);
    const agency = parseExpense({ ...ok, link: `request:${REQ}` }, NOW);
    assert.ok(agency.ok && agency.data.requestId === REQ && agency.data.personalJobId === null);
  });
  it("reports every problem at once", () => {
    const r = parseExpense({ spentOn: "2026-02-30", category: "travel", amount: "0", description: " ", link: "job:nope" }, NOW);
    assert.ok(!r.ok);
    if (!r.ok) for (const f of ["spentOn", "category", "amount", "description", "link"] as const) assert.ok(r.fieldErrors[f], f);
  });
  it("allows today and a day ahead of UTC, but not later, and not before 2000", () => {
    assert.ok(parseExpense({ ...ok, spentOn: "2026-11-30" }, NOW).ok);
    for (const spentOn of ["2026-12-02", "1999-12-31"]) {
      const r = parseExpense({ ...ok, spentOn }, NOW);
      assert.ok(!r.ok && r.fieldErrors.spentOn, spentOn);
    }
  });
  it("holds the description to 80 characters", () => {
    assert.ok(parseExpense({ ...ok, description: "x".repeat(80) }, NOW).ok);
    assert.ok(!parseExpense({ ...ok, description: "x".repeat(81) }, NOW).ok);
  });
  it("a link is empty, a personal job or an agency job, and nothing else", () => {
    assert.deepEqual(parseLink(""), { personalJobId: null, requestId: null });
    for (const bad of ["job:", "offer:" + JOB, JOB, `job:${JOB}x`, `request:${JOB};drop`]) assert.equal(parseLink(bad), null, bad);
  });
});

describe("the related-job window", () => {
  it("is seven days either side, inclusive, across a month and a year", () => {
    assert.ok(withinWindow("2026-03-10", "2026-03-17") && withinWindow("2026-03-10", "2026-03-03"));
    assert.ok(!withinWindow("2026-03-10", "2026-03-18") && !withinWindow("2026-03-10", "2026-03-02"));
    assert.ok(withinWindow("2025-12-28", "2026-01-03"));
  });
  it("offers the near jobs, nearest first, and keeps the one already chosen", () => {
    assert.deepEqual(relatedJobChoices(jobs, "2026-03-15").map((j) => j.kind), ["agency", "personal"]);
    assert.deepEqual(relatedJobChoices(jobs, "2026-03-01"), []);
    assert.deepEqual(relatedJobChoices(jobs, "2026-03-01", `job:${JOB}`).map((j) => j.key), [`job:${JOB}`]);
    assert.deepEqual(relatedJobChoices(jobs, ""), []);
  });
});

describe("the tax year", () => {
  const rows = [
    expense(1, { amountCents: 29 }), expense(2, { amountCents: 115 }), expense(3, { category: "equipment", amountCents: 4999, spentOn: "2025-12-31" }),
    expense(4, { category: "dues_insurance", amountCents: 16500, spentOn: "2026-01-01" }),
  ];
  it("sums each category and the year in cents, counting only that calendar year", () => {
    const s = summarizeYear(rows, miles, 2026);
    assert.deepEqual(s.categories.map((c) => [c.category, c.count, c.cents]), [
      ["parking_tolls", 2, 144], ["ceu_training", 0, 0], ["equipment", 0, 0], ["dues_insurance", 1, 16500], ["other", 0, 0],
    ]);
    assert.deepEqual([s.count, s.cents], [3, 16644]);
    const before = summarizeYear(rows, miles, 2025);
    assert.deepEqual([before.count, before.cents], [1, 4999]);
  });
  it("keeps agency-approved and personal miles apart, combines them, and leaves miles not yet approved out", () => {
    const s = summarizeYear(rows, miles, 2026);
    assert.deepEqual([s.agencyMiles, s.personalMiles, s.combinedMiles, s.pendingMiles], [30.8, 20, 50.8, 12]);
    const before = summarizeYear(rows, miles, 2025);
    assert.deepEqual([before.agencyMiles, before.personalMiles, before.combinedMiles, before.pendingMiles], [8, 7.5, 15.5, 3]);
  });
  it("a source that could not be read is unavailable, never zero, and there is no combined figure", () => {
    const noPersonal = summarizeYear(rows, { ...miles, personal: { status: "not_ready" } }, 2026);
    assert.deepEqual([noPersonal.agencyMiles, noPersonal.personalMiles, noPersonal.combinedMiles], [30.8, null, null]);
    const noAgency = summarizeYear(rows, { ...miles, agency: { status: "error" } }, 2026);
    assert.deepEqual([noAgency.agencyMiles, noAgency.personalMiles, noAgency.combinedMiles, noAgency.pendingMiles], [null, 20, null, 0]);
  });
  it("offers the years with data plus this one, newest first", () => {
    assert.deepEqual(taxYears(rows, miles, 2027), [2027, 2026, 2025]);
    assert.deepEqual(taxYears([], { agency: { status: "error" }, personal: { status: "not_ready" } }, 2026), [2026]);
  });
  it("a new expense is dated today for this year, and the last day for another", () => {
    assert.equal(emptyExpenseForm("2026-11-29", 2026).spentOn, "2026-11-29");
    assert.equal(emptyExpenseForm("2026-11-29", 2025).spentOn, "2025-12-31");
    assert.equal(emptyExpenseForm("2026-11-29", 2026, "equipment").category, "equipment");
    assert.equal(expenseFormValues(expense(1, { amountCents: 1850 })).amount, "18.50");
  });
});

describe("filters and the export address", () => {
  const rows = [
    expense(1, { description: "Downtown garage", spentOn: "2026-01-05", amountCents: 500 }),
    expense(2, { description: "Headset", category: "equipment", spentOn: "2026-06-05", amountCents: 4999 }),
    expense(3, { description: "Bridge toll", spentOn: "2026-09-05", amountCents: 300 }),
    expense(4, { description: "Old garage", spentOn: "2025-09-05" }),
  ];
  const f = (patch: Partial<ExpenseFilters>): ExpenseFilters => ({ ...DEFAULT_EXPENSE_FILTERS, ...patch });
  const names = (patch: Partial<ExpenseFilters>) => applyExpenseFilters(rows, 2026, f(patch)).map((e) => e.description);
  it("keeps to the year, searches description and category, filters and sorts", () => {
    assert.deepEqual(names({}), ["Bridge toll", "Headset", "Downtown garage"]);
    assert.deepEqual(names({ sort: "oldest" }), ["Downtown garage", "Headset", "Bridge toll"]);
    assert.deepEqual(names({ sort: "largest" }), ["Headset", "Downtown garage", "Bridge toll"]);
    assert.deepEqual(names({ category: "equipment" }), ["Headset"]);
    assert.deepEqual(names({ query: "GARAGE" }), ["Downtown garage"]);
    assert.deepEqual(names({ query: "tolls bridge" }), ["Bridge toll"], "the category's name counts");
  });
  it("the links carry the year and the view; the summary carries the year only", () => {
    assert.equal(expenseExportHref(2026, "lines"), "/api/my-work/expenses/export?year=2026");
    assert.equal(expenseExportHref(2026, "lines", f({ category: "equipment", query: " head " })), "/api/my-work/expenses/export?year=2026&category=equipment&q=head");
    assert.equal(expenseExportHref(2025, "summary", f({ category: "equipment" })), "/api/my-work/expenses/export?year=2025&report=summary");
  });
  it("the route accepts only a real year, report and category", () => {
    const read = (query: string) => parseExpenseExportQuery(new URLSearchParams(query));
    const ok = read("year=2026&category=other&q=" + "x".repeat(300));
    assert.ok(ok.ok && ok.year === 2026 && ok.report === "lines" && ok.filters.category === "other" && ok.filters.query.length === 100);
    for (const bad of ["", "year=", "year=26", "year=1999", "year=2101", "year=2026.5", "year=abcd", "year=2026 OR 1", "year=2026&report=all", "year=2026&category=travel"]) assert.equal(read(bad).ok, false, bad);
  });
});

describe("the CSVs", () => {
  const lines = (text: string) => text.slice(1).split("\r\n");
  it("line items: header, plain amounts, a related job as its type and date only, never its title", () => {
    const text = expenseLinesCsv([expense(1, { amountCents: 1850, link: `request:${REQ}` }), expense(2, { link: `job:${JOB}` }), expense(3), expense(4, { link: "request:gone" })], jobs);
    assert.ok(text.startsWith("﻿"));
    const [header, agency, personal, none, gone] = lines(text);
    assert.equal(header, "Date,Category,Vendor or description,Amount (USD),Related job,Job date");
    assert.equal(agency, "2026-03-10,Parking & Tolls,Garage 1,18.50,Agency job,2026-03-17");
    assert.equal(personal, "2026-03-10,Parking & Tolls,Garage 2,1.00,Personal job,2026-03-10");
    assert.equal(none, "2026-03-10,Parking & Tolls,Garage 3,1.00,,");
    assert.equal(gone, "2026-03-10,Parking & Tolls,Garage 4,1.00,Agency job,");
    assert.ok(!text.includes("Secret Client") && !text.includes("Private Client"));
  });
  it("writes every formula-like start (= + - @, tab, carriage return) as text", () => {
    for (const start of ["=", "+", "-", "@", "\t", "\r"]) {
      const text = expenseLinesCsv([expense(1, { description: `${start}cmd` })], []);
      assert.ok(text.includes(`'${start}cmd`), JSON.stringify(start));
    }
  });
  it("summary: each category, the total, the three mileage lines and the note", () => {
    const rows = lines(expenseSummaryCsv(summarizeYear([expense(1, { amountCents: 1850 })], miles, 2026)));
    assert.equal(rows[0], "Tax year,Section,Item,Count,Amount (USD),Miles");
    assert.ok(rows.includes("2026,Expenses,Parking & Tolls,1,18.50,"));
    assert.ok(rows.includes("2026,Expenses,All categories,1,18.50,"));
    assert.ok(rows.includes("2026,Mileage,Agency-approved miles,,,30.8"));
    assert.ok(rows.includes("2026,Mileage,Completed personal job miles,,,20.0"));
    assert.ok(rows.includes("2026,Mileage,Combined miles,,,50.8"));
    assert.ok(rows.at(-1)?.includes("Not tax advice"));
    assert.equal(rows.length, 11);
  });
  it("summary: an unavailable source says so", () => {
    const text = expenseSummaryCsv(summarizeYear([], { ...miles, personal: { status: "not_ready" } }, 2026));
    assert.ok(text.includes("Completed personal job miles,,,Unavailable") && text.includes("Combined miles,,,Unavailable"));
  });
});
