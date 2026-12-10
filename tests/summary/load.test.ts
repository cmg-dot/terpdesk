import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, interpreter, reset, state } from "../availability/harness";
import { ME, invoiceRow, sentRow, uuid } from "../invoicing/fixtures";

/** The loader: invoices, expenses and miles each fail on their own, and the year falls back to the current one. */

const pgError = (code: string): Error => Object.assign(new Error("pg"), { code });
const expenseRow = (spentOn: string, amountCents: number) => ({
  id: `00000000-0000-4000-8000-${String(amountCents).padStart(12, "0")}`, interpreterId: ME, spentOn, category: "parking_tolls", amountCents, description: "Parking",
  personalJobId: null, requestId: null, createdAt: new Date("2026-01-01T00:00:00Z"), updatedAt: new Date("2026-01-01T00:00:00Z"),
});

before(install);
beforeEach(() => {
  reset();
  state.session = interpreter(ME);
  state.rows.interpreter_invoices = [];
  state.rows.interpreter_expenses = [];
  state.rows.interpreter_personal_jobs = [];
});
const load = async (year?: string) => (await import("@/lib/summary/load")).loadQuarterlySummary(year);

describe("loadQuarterlySummary", () => {
  it("invoices not set up, expenses and miles still shown", async () => {
    state.errors.interpreter_invoices = pgError("42P01");
    state.rows.interpreter_expenses = [expenseRow("2026-02-03", 1250)];
    const data = await load();
    assert.equal(data.status, "ok");
    if (data.status !== "ok") return;
    assert.equal(data.sources.invoices, "not_ready");
    assert.equal(data.summary.total.incomeCents, null);
    assert.equal(data.sources.expenses, "ok");
    assert.equal(data.summary.total.expenseCents, 1250);
  });
  it("expenses not set up", async () => {
    state.errors.interpreter_expenses = pgError("42P01");
    const data = await load();
    assert.ok(data.status === "ok");
    if (data.status !== "ok") return;
    assert.deepEqual([data.sources.expenses, data.summary.total.expenseCents, data.sources.invoices], ["not_ready", null, "ok"]);
  });
  it('another error is "error", logged, not thrown', async () => {
    state.errors.interpreter_invoices = new Error("connection reset");
    const data = await load();
    assert.ok(data.status === "ok" && data.sources.invoices === "error");
  });
  it("the year", async () => {
    state.rows.interpreter_expenses = [expenseRow("2025-06-01", 500)];
    const asked = await load("2025");
    assert.ok(asked.status === "ok" && asked.year === 2025 && asked.summary.total.expenseCents === 500);
    for (const bad of ["abc", "1999", undefined]) {
      const data = await load(bad);
      assert.ok(data.status === "ok" && data.year === Number(data.today.slice(0, 4)), String(bad));
    }
  });
  it("counts sent invoices whatever their year", async () => {
    state.rows.interpreter_invoices = [
      sentRow({ id: uuid(61) }), sentRow({ id: uuid(62), invoiceDate: "2025-11-02" }),
      sentRow({ id: uuid(63), status: "paid", paidOn: "2026-12-11" }), invoiceRow({ id: uuid(64) }),
    ];
    const data = await load();
    assert.ok(data.status === "ok" && data.unpaidSent === 2, JSON.stringify(data.status === "ok" ? data.unpaidSent : data));
    state.errors.interpreter_invoices = pgError("42P01");
    const gone = await load();
    assert.ok(gone.status === "ok" && gone.unpaidSent === null);
  });
  it("not linked", async () => {
    state.session = null;
    assert.deepEqual(await load(), { status: "not_linked" });
  });
});
