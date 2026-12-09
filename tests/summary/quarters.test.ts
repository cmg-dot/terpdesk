import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { summarizeYear } from "@/lib/expenses";
import type { ExpenseView, TaxMiles } from "@/lib/expenses";
import type { InvoiceSummary } from "@/lib/invoicing/types";
import type { InvoiceStatus } from "@/lib/invoicing/limits";

/** Quarter rules: calendar quarters by the day each record carries, paid invoices only, whole cents, the Expenses card's miles, null never 0. */

const inv = (status: InvoiceStatus, paidOn: string | null, totalCents: number, n = Math.random()): InvoiceSummary => ({
  id: `i-${n}`, payerId: "p", status, number: status === "draft" ? null : 1, payerName: "Acme", invoiceDate: "2026-01-01", dueDate: "2026-01-31", paidOn, totalCents, createdAt: "2026-01-01T00:00:00Z",
});
const exp = (spentOn: string, amountCents: number): ExpenseView => ({ id: `e-${spentOn}-${amountCents}`, spentOn, category: "parking_tolls", amountCents, description: "Parking", link: "", createdAt: "2026-01-01T00:00:00Z" });
const noMiles: TaxMiles = { agency: { status: "ok", approved: [], pending: [] }, personal: { status: "ok", items: [] } };
const load = async () => import("@/lib/summary/quarters");

describe("quarterOf", () => {
  it("quarterOf boundaries", async () => {
    const { quarterOf, QUARTER_LABELS } = await load();
    const cases: [string, number][] = [["2026-03-31", 1], ["2026-04-01", 2], ["2026-06-30", 2], ["2026-07-01", 3], ["2026-09-30", 3], ["2026-10-01", 4], ["2026-12-31", 4], ["2027-01-01", 1]];
    for (const [day, q] of cases) assert.equal(quarterOf(day), q, day);
    assert.deepEqual(QUARTER_LABELS, { 1: "Jan–Mar", 2: "Apr–Jun", 3: "Jul–Sep", 4: "Oct–Dec" });
  });
});

describe("summarizeQuarters", () => {
  const run = async (over: Record<string, unknown>) => (await load()).summarizeQuarters({ year: 2026, today: "2026-12-31", invoices: [], expenses: [], miles: noMiles, ...over } as never);

  it("only paid invoices count, by paid_on", async () => {
    const s = await run({ invoices: [inv("paid", "2026-03-31", 10000), inv("paid", "2026-04-01", 25050), inv("sent", null, 9999), inv("void", null, 7777), inv("draft", null, 5555), inv("paid", "2025-12-31", 4444)] });
    assert.deepEqual(s.quarters.map((q) => [q.incomeCents, q.paidCount]), [[10000, 1], [25050, 1], [0, 0], [0, 0]]);
    assert.deepEqual([s.total.incomeCents, s.total.paidCount], [35050, 2]);
    assert.deepEqual(s.quarters.map((q) => [q.label, q.range]), [["Q1", "Jan–Mar"], ["Q2", "Apr–Jun"], ["Q3", "Jul–Sep"], ["Q4", "Oct–Dec"]]);
  });
  it("expenses by spent_on in whole cents", async () => {
    const s = await run({ expenses: [exp("2026-01-05", 1999), exp("2026-03-31", 1), exp("2026-11-30", 500), exp("2025-06-01", 123)] });
    assert.deepEqual(s.quarters.map((q) => [q.expenseCents, q.expenseCount]), [[2000, 2], [0, 0], [0, 0], [500, 1]]);
    assert.deepEqual([s.total.expenseCents, s.total.expenseCount], [2500, 3]);
  });
  it("miles match the Expenses card", async () => {
    const miles: TaxMiles = { agency: { status: "ok", approved: [{ date: "2026-02-10", miles: 12.35 }], pending: [{ date: "2026-02-11", miles: 5 }] }, personal: { status: "ok", items: [{ date: "2026-05-01", miles: 8.5 }] } };
    const s = await run({ miles });
    assert.deepEqual([s.quarters[0].agencyMiles, s.quarters[0].personalMiles, s.quarters[1].agencyMiles, s.quarters[1].personalMiles], [12.4, 0, 0, 8.5]);
    const card = summarizeYear([], miles, 2026);
    assert.deepEqual([s.total.agencyMiles, s.total.personalMiles, s.total.combinedMiles], [card.agencyMiles, card.personalMiles, card.combinedMiles]);
  });
  it("unreadable sources are null, never zero", async () => {
    const s = await run({ invoices: null, expenses: null, miles: { agency: { status: "ok", approved: [{ date: "2026-01-02", miles: 3 }], pending: [] }, personal: { status: "not_ready" } } });
    for (const p of [...s.quarters, s.total]) assert.deepEqual([p.incomeCents, p.expenseCents, p.personalMiles, p.combinedMiles], [null, null, null, null]);
    assert.equal(s.quarters[0].agencyMiles, 3);
    assert.equal(s.total.agencyMiles, 3);
  });
  it("states against today", async () => {
    assert.deepEqual((await run({ today: "2026-05-14" })).quarters.map((q) => q.state), ["past", "current", "future", "future"]);
    assert.deepEqual((await run({ year: 2025, today: "2026-05-14" })).quarters.map((q) => q.state), ["past", "past", "past", "past"]);
    assert.deepEqual((await run({ year: 2027, today: "2026-05-14" })).quarters.map((q) => q.state), ["future", "future", "future", "future"]);
  });
  it("a future quarter with records shows them", async () => {
    const s = await run({ today: "2026-03-31", expenses: [exp("2026-04-01", 900)] });
    assert.deepEqual([s.quarters[1].state, s.quarters[1].empty, s.quarters[1].expenseCents], ["future", false, 900]);
    assert.equal(s.total.expenseCents, 900);
    assert.equal(s.quarters[2].empty, true);
  });
});

describe("summaryYears", () => {
  it("years", async () => {
    const { summaryYears } = await load();
    assert.deepEqual(summaryYears([inv("paid", "2024-08-01", 100), inv("sent", null, 5)], [exp("2025-03-01", 100)], noMiles, 2026), [2026, 2025, 2024]);
    assert.deepEqual(summaryYears(null, null, noMiles, 2026), [2026]);
  });
});
