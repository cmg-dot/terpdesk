import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, renderWhere, reset, state } from "../availability/harness";
import { ME, NOW, invoiceRow, jobRow, lineRow, payerRow, sentRow, settingsRow, uuid } from "./fixtures";
import type * as Store from "@/lib/invoicing/store";

/** The reads: always the signed-in interpreter's own rows, shown from the frozen copy once sent. */

let store: typeof Store;
before(async () => {
  await install();
  store = await import("@/lib/invoicing/store");
});
beforeEach(reset);

const T = { invoices: "interpreter_invoices", lines: "interpreter_invoice_lines", payers: "interpreter_payers", settings: "interpreter_invoice_settings", jobs: "interpreter_personal_jobs" };
const paramsOf = async (table: string): Promise<unknown[]> => {
  const all = await Promise.all(state.wheres.filter((w) => w.table === table).map((w) => renderWhere(w.condition)));
  return all.flatMap((r) => r.params);
};

describe("listInvoices", () => {
  it("names a draft's payer as it is now and a sent invoice's payer as it was frozen", async () => {
    state.rows[T.invoices] = [invoiceRow({ id: uuid(51) }), sentRow({ id: uuid(52), payerId: uuid(1) })];
    state.rows[T.payers] = [payerRow()];
    const list = await store.listInvoices(ME);
    assert.deepEqual(list.map((i) => [i.status, i.number, i.payerName, i.totalCents]), [["draft", null, "Acme Interpreting LLC", 15700], ["sent", 3, "Frozen Co", 15700]]);
    assert.ok((await paramsOf(T.invoices)).includes(ME), "scoped to the interpreter");
  });
});

describe("readInvoice", () => {
  it("is null when there is no such invoice for this interpreter", async () => {
    assert.equal(await store.readInvoice(ME, uuid(50)), null);
    const params = await paramsOf(T.invoices);
    assert.ok(params.includes(ME) && params.includes(uuid(50)), "both the id and the interpreter are in the query");
  });
  it("gives a draft with its lines and the payer as it is now, and no frozen copy", async () => {
    state.rows[T.invoices] = [invoiceRow()];
    state.rows[T.lines] = [lineRow(1), lineRow(2)];
    state.rows[T.payers] = [payerRow()];
    const d = await store.readInvoice(ME, uuid(50));
    assert.ok(d);
    assert.equal(d.frozen, null);
    assert.equal(d.payer?.name, "Acme Interpreting LLC");
    assert.deepEqual(d.lines.map((l) => l.position), [0, 1]);
    assert.equal(d.lines[0].startsAt, "2026-12-10T17:00:00.000Z");
  });
  it("gives a sent invoice from its frozen copy, whatever the payer row says now", async () => {
    state.rows[T.invoices] = [sentRow()];
    state.rows[T.lines] = [lineRow(1)];
    state.rows[T.payers] = [payerRow({ name: "Changed Name", hourlyCents: 20000 })];
    const d = await store.readInvoice(ME, uuid(50));
    assert.ok(d?.frozen);
    assert.deepEqual([d.frozen.number, d.frozen.payer.name, d.frozen.rate.hourlyCents, d.frozen.invoiceDate, d.frozen.dueDate, d.frozen.terms], [3, "Frozen Co", 9000, "2026-12-11", "2027-01-10", "net_30"]);
    assert.equal(d.frozen.from.name, "Jo Terp ASL");
    assert.equal(d.frozen.sentAt, "2026-12-11T18:00:00.000Z");
  });
});

describe("payers and settings", () => {
  it("lists a payer as the form needs it", async () => {
    state.rows[T.payers] = [payerRow(), payerRow({ id: uuid(2), name: "Old Co", archivedAt: new Date() })];
    const list = await store.listPayers(ME, { includeArchived: true });
    assert.deepEqual(list.map((p) => [p.name, p.archived, p.hourlyCents, p.mileageRateTenths, p.terms]), [["Acme Interpreting LLC", false, 9500, 725, "net_30"], ["Old Co", true, 9500, 725, "net_30"]]);
  });
  it("leaves archived payers out unless asked, in the query itself", async () => {
    await store.listPayers(ME, { includeArchived: false });
    const where = state.wheres.find((w) => w.table === T.payers);
    assert.ok(where);
    assert.match((await renderWhere(where.condition)).sql, /"archived_at" is null/);
    reset();
    await store.listPayers(ME, { includeArchived: true });
    assert.doesNotMatch((await renderWhere(state.wheres.find((w) => w.table === T.payers)?.condition)).sql, /archived_at/);
  });
  it("reads the business details, or null before any are saved", async () => {
    assert.equal(await store.readSettings(ME), null);
    state.rows[T.settings] = [settingsRow()];
    assert.deepEqual(await store.readSettings(ME), { businessName: "Jo Terp ASL", address: "9 Oak Ave", contact: "jo@example.test", paymentInstructions: "Zelle", nextNumber: 7 });
  });
});

describe("eligibleJobs", () => {
  it("offers only ended jobs with worked time that are not on a live invoice", async () => {
    state.rows[T.jobs] = [jobRow(1), jobRow(2, 90, -3), jobRow(3, 0), jobRow(4)];
    state.rows[T.lines] = [{ personalJobId: uuid(104) }];
    const jobs = await store.eligibleJobs(ME, NOW.getTime());
    assert.deepEqual(jobs.map((j) => j.id), [uuid(101)]);
    assert.ok((await paramsOf(T.jobs)).includes(ME));
    assert.ok((await paramsOf(T.lines)).includes(ME), "the live lines are the interpreter's own");
  });
  it("keeps the jobs already on the draft being edited, by leaving that draft out of the live lines", async () => {
    state.rows[T.jobs] = [jobRow(1)];
    await store.eligibleJobs(ME, NOW.getTime(), { includeDraftId: uuid(50) });
    const { sql, params } = await renderWhere(state.wheres.find((w) => w.table === T.lines)?.condition);
    assert.ok(params.includes(uuid(50)));
    assert.match(sql, /<>/);
  });
});

describe("invoicedJobLabels", () => {
  it("labels a job by its invoice number, or Draft", async () => {
    state.rows[T.lines] = [{ personalJobId: uuid(101), invoiceId: uuid(51) }, { personalJobId: uuid(102), invoiceId: uuid(52) }];
    state.rows[T.invoices] = [{ id: uuid(51), status: "sent", number: 3 }, { id: uuid(52), status: "draft", number: null }];
    assert.deepEqual(await store.invoicedJobLabels(ME, [uuid(101), uuid(102), uuid(103)]), { [uuid(101)]: "INV-0003", [uuid(102)]: "Draft" });
  });
  it("asks about no jobs without asking the database", async () => {
    assert.deepEqual(await store.invoicedJobLabels(ME, []), {});
    assert.deepEqual(state.ops, []);
  });
});

describe("a draft follows the payer's current terms (so Mark sent never surprises)", () => {
  it("readInvoice reprices a draft's lines and totals from the payer as it is now", async () => {
    state.rows[T.invoices] = [invoiceRow()]; // stored at $95 per hour: 15700
    state.rows[T.lines] = [lineRow(1)];
    state.rows[T.payers] = [payerRow({ hourlyCents: 12000 })];
    const d = await store.readInvoice(ME, uuid(50));
    assert.ok(d);
    assert.deepEqual([d.lines[0].serviceCents, d.lines[0].mileageCents, d.lines[0].amountCents], [18000, 1450, 19450]);
    assert.deepEqual([d.serviceCents, d.mileageCents, d.totalCents], [18000, 1450, 19450]);
  });
  it("leaves a sent invoice's lines and totals exactly as they were frozen", async () => {
    state.rows[T.invoices] = [sentRow()];
    state.rows[T.lines] = [lineRow(1)];
    state.rows[T.payers] = [payerRow({ hourlyCents: 12000 })];
    const d = await store.readInvoice(ME, uuid(50));
    assert.deepEqual([d?.lines[0].amountCents, d?.totalCents], [15700, 15700]);
  });
  it("the list shows a draft's total from the payer as it is now, and a sent invoice's as frozen", async () => {
    state.rows[T.invoices] = [invoiceRow({ id: uuid(51) }), sentRow({ id: uuid(52) })];
    state.rows[T.lines] = [lineRow(1, { invoiceId: uuid(51) })];
    state.rows[T.payers] = [payerRow({ hourlyCents: 12000 })];
    const list = await store.listInvoices(ME);
    assert.deepEqual(list.map((i) => i.totalCents), [19450, 15700]);
  });
});
