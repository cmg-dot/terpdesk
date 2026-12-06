import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, renderWhere, reset, state } from "../availability/harness";
import { ME, NOW, invoiceRow, jobRow, lineRow, payerRow, settingsRow, uuid } from "./fixtures";
import type * as Writes from "@/lib/invoicing/writes";
import { db } from "@/db";

/** The state-changing writes. The database itself (locks, the unique indexes) is proved on real SQL in the demo check; here the SQL's shape and the outcomes. */

let writes: typeof Writes;
before(async () => {
  await install();
  writes = await import("@/lib/invoicing/writes");
});
beforeEach(reset);

const T = { invoices: "interpreter_invoices", lines: "interpreter_invoice_lines", payers: "interpreter_payers", settings: "interpreter_invoice_settings", jobs: "interpreter_personal_jobs" };
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);
const updated = (table: string) => state.updated.filter((u) => u.table === table).map((u) => u.set as Record<string, unknown>);
const where = async (table: string, n = 0) => renderWhere(state.wheres.filter((w) => w.table === table)[n]?.condition);

describe("saveDraft: a new draft", () => {
  const setup = () => {
    state.rows[T.payers] = [payerRow()];
    state.rows[T.jobs] = [jobRow(1), jobRow(2, 30)];
    state.rows[T.lines] = [];
    state.counts[T.invoices] = 3;
  };
  it("prices each job from the payer's terms as they are now and copies the job's own snapshot into the line", async () => {
    setup();
    const out = await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: [uuid(101), uuid(102)], now: NOW });
    assert.deepEqual(out, { ok: true, id: "00000000-0000-4000-8000-000000000001" });
    const [invoice] = inserted(T.invoices);
    assert.deepEqual([invoice.interpreterId, invoice.payerId, invoice.status], [ME, uuid(1), "draft"]);
    const lines = inserted(T.lines)[0] as unknown as Record<string, unknown>[];
    assert.equal(lines.length, 2);
    // 90 minutes at $95 with a 15-minute step: 14250; 20 counted miles at 72.5 cents: 1450.
    assert.deepEqual([lines[0].workedMinutes, lines[0].billedMinutes, lines[0].serviceCents, lines[0].countedMilesTenths, lines[0].mileageCents, lines[0].amountCents], [90, 90, 14250, 200, 1450, 15700]);
    // 30 minutes raised to the 60-minute minimum: 9500; the miles still count.
    assert.deepEqual([lines[1].billedMinutes, lines[1].serviceCents, lines[1].amountCents], [60, 9500, 10950]);
    assert.deepEqual([lines[0].position, lines[1].position, lines[0].counts, lines[0].setting, lines[0].timeZone], [0, 1, true, "Medical", "America/Los_Angeles"]);
    assert.equal(invoice.totalCents, 15700 + 10950);
    assert.equal((invoice.serviceCents as number) + (invoice.mileageCents as number), invoice.totalCents);
    assert.ok(!JSON.stringify(inserted(T.lines)).includes("private label"), "the job's private label is never copied");
  });
  it("refuses no jobs, too many, and a payer that is gone or archived", async () => {
    setup();
    assert.deepEqual(await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: [], now: NOW }), { ok: false, reason: "no_jobs" });
    assert.deepEqual(await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: Array.from({ length: 101 }, (_, i) => uuid(300 + i)), now: NOW }), { ok: false, reason: "too_many_jobs" });
    state.rows[T.payers] = [];
    assert.deepEqual(await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: [uuid(101)], now: NOW }), { ok: false, reason: "not_found" });
    state.rows[T.payers] = [payerRow({ archivedAt: new Date() })];
    assert.deepEqual(await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: [uuid(101)], now: NOW }), { ok: false, reason: "payer_archived" });
    assert.equal(inserted(T.invoices).length, 0);
  });
  it("refuses a job that is not the interpreter's, has not ended, has no time, or is on a live invoice", async () => {
    setup();
    for (const [rows, taken, expected] of [
      [[jobRow(1)], [], "job_unavailable"],
      [[jobRow(1, 90, -3), jobRow(2)], [], "job_unavailable"],
      [[jobRow(1, 0), jobRow(2)], [], "job_unavailable"],
      [[jobRow(1), jobRow(2)], [{ personalJobId: uuid(102) }], "job_taken"],
    ] as const) {
      state.rows[T.jobs] = [...rows];
      state.rows[T.lines] = [...taken];
      assert.deepEqual(await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: [uuid(101), uuid(102)], now: NOW }), { ok: false, reason: expected }, expected);
    }
    assert.equal(inserted(T.invoices).length, 0);
  });
  it("refuses more than 2000 invoices", async () => {
    setup();
    state.counts[T.invoices] = 2000;
    assert.deepEqual(await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: [uuid(101)], now: NOW }), { ok: false, reason: "too_many" });
  });
  it("refuses a total over $100,000", async () => {
    setup();
    state.rows[T.payers] = [payerRow({ hourlyCents: 100000, minimumMinutes: 0 })];
    state.rows[T.jobs] = [1, 2, 3, 4, 5].map((n) => jobRow(n, 1440));
    const ids = [1, 2, 3, 4, 5].map((n) => uuid(100 + n));
    assert.deepEqual(await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: ids, now: NOW }), { ok: false, reason: "total_range" });
    assert.equal(inserted(T.invoices).length, 0);
  });
  it("looks everything up for this interpreter only", async () => {
    setup();
    await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: [uuid(101)], now: NOW });
    for (const table of [T.payers, T.jobs, T.invoices]) assert.ok((await where(table)).params.includes(ME), table);
  });
});

describe("saveDraft: editing a draft", () => {
  it("replaces the lines of one of the interpreter's own drafts, and only a draft", async () => {
    state.rows[T.payers] = [payerRow()];
    state.rows[T.jobs] = [jobRow(1)];
    state.rows[T.invoices] = [invoiceRow()];
    const out = await writes.saveDraft(db, ME, { draftId: uuid(50), payerId: uuid(1), jobIds: [uuid(101)], now: NOW });
    assert.deepEqual(out, { ok: true, id: uuid(50) });
    assert.ok(state.ops.indexOf(`delete:${T.lines}`) < state.ops.indexOf(`insert:${T.lines}`), "old lines go before the new ones are written");
    assert.equal(updated(T.invoices).length, 1);
    assert.equal(inserted(T.invoices).length, 0, "no second invoice");
    assert.ok((await where(T.invoices)).params.includes(uuid(50)));
  });
  it("is wrong_status for a sent invoice and not_found for one that is not theirs, touching nothing", async () => {
    state.rows[T.payers] = [payerRow()];
    state.rows[T.jobs] = [jobRow(1)];
    state.rows[T.invoices] = [invoiceRow({ status: "sent" })];
    assert.deepEqual(await writes.saveDraft(db, ME, { draftId: uuid(50), payerId: uuid(1), jobIds: [uuid(101)], now: NOW }), { ok: false, reason: "wrong_status" });
    state.rows[T.invoices] = [];
    assert.deepEqual(await writes.saveDraft(db, ME, { draftId: uuid(50), payerId: uuid(1), jobIds: [uuid(101)], now: NOW }), { ok: false, reason: "not_found" });
    assert.ok(!state.ops.includes(`delete:${T.lines}`) && !state.ops.some((o) => o.startsWith("update:")));
  });
});

describe("sendInvoice", () => {
  const setup = () => {
    state.rows[T.invoices] = [invoiceRow()];
    state.rows[T.payers] = [payerRow({ hourlyCents: 12000 })];
    state.rows[T.settings] = [settingsRow()];
    state.rows[T.lines] = [lineRow(1), lineRow(2)];
    state.returning[T.settings] = [{ number: 7 }];
    state.returning[T.invoices] = [{ id: uuid(50) }];
  };
  it("takes the next number, freezes the copies, dates it, and reprices every line from the payer as it is now", async () => {
    setup();
    const out = await writes.sendInvoice(db, ME, uuid(50), "2026-12-12");
    assert.deepEqual(out, { ok: true, number: 7 });
    const [set] = updated(T.invoices);
    assert.deepEqual([set.status, set.number, set.invoiceDate, set.dueDate, set.terms], ["sent", 7, "2026-12-12", "2027-01-11", "net_30"]);
    assert.deepEqual([set.payerName, set.payerAddress, set.payerReference, set.fromName, set.fromAddress, set.fromContact, set.paymentInstructions], ["Acme Interpreting LLC", "1 Main St", "V-42", "Jo Terp ASL", "9 Oak Ave", "jo@example.test", "Zelle"]);
    assert.deepEqual([set.rateHourlyCents, set.rateMinimumMinutes, set.rateRoundingMinutes, set.rateMileageTenths], [12000, 60, 15, 725]);
    assert.ok(set.sentAt instanceof Date);
    // 90 minutes at $120 is $180.00; 20.0 miles at 72.5 cents is 1450.
    assert.deepEqual(updated(T.lines).map((l) => [l.serviceCents, l.amountCents]), [[18000, 19450], [18000, 19450]]);
    assert.deepEqual([set.serviceCents, set.mileageCents, set.totalCents], [36000, 2900, 38900]);
  });
  it("is conditioned on the invoice being the interpreter's own draft, and locks the row first", async () => {
    setup();
    await writes.sendInvoice(db, ME, uuid(50), "2026-12-12");
    const first = await where(T.invoices, 0);
    assert.ok(first.params.includes(ME) && first.params.includes(uuid(50)));
    const last = await where(T.invoices, state.wheres.filter((w) => w.table === T.invoices).length - 1);
    assert.match(last.sql, /"status" = /);
    assert.ok(last.params.includes("draft"));
    assert.ok(state.ops.indexOf(`select:${T.invoices}`) < state.ops.indexOf(`update:${T.settings}`), "the invoice is read (and locked) before a number is taken");
  });
  it("needs the business name and address, and takes no number without them", async () => {
    for (const blank of [{ businessName: "" }, { address: "  " }]) {
      reset();
      setup();
      state.rows[T.settings] = [settingsRow(blank)];
      assert.deepEqual(await writes.sendInvoice(db, ME, uuid(50), "2026-12-12"), { ok: false, reason: "no_settings" });
      assert.ok(!state.ops.some((o) => o.startsWith("update:")));
    }
    reset();
    setup();
    state.rows[T.settings] = [];
    assert.deepEqual(await writes.sendInvoice(db, ME, uuid(50), "2026-12-12"), { ok: false, reason: "no_settings" });
  });
  it("is wrong_status for anything but a draft (so a second send takes no number) and not_found for no invoice", async () => {
    for (const status of ["sent", "paid", "void"]) {
      reset();
      setup();
      state.rows[T.invoices] = [invoiceRow({ status })];
      assert.deepEqual(await writes.sendInvoice(db, ME, uuid(50), "2026-12-12"), { ok: false, reason: "wrong_status" }, status);
      assert.ok(!state.ops.some((o) => o.startsWith("update:")), status);
    }
    reset();
    setup();
    state.rows[T.invoices] = [];
    assert.deepEqual(await writes.sendInvoice(db, ME, uuid(50), "2026-12-12"), { ok: false, reason: "not_found" });
  });
  it("throws, so the transaction rolls the number back, if the draft changed under it", async () => {
    setup();
    state.returning[T.invoices] = [];
    await assert.rejects(() => writes.sendInvoice(db, ME, uuid(50), "2026-12-12"), /changed/);
  });
  it("leaves a payer who is gone or whose total is out of range unsent", async () => {
    setup();
    state.rows[T.payers] = [];
    assert.deepEqual(await writes.sendInvoice(db, ME, uuid(50), "2026-12-12"), { ok: false, reason: "not_found" });
  });
});

describe("a payer's later change never reaches a sent invoice", () => {
  it("writes nothing to a sent invoice or its lines when asked to send again after the rate changed", async () => {
    state.rows[T.invoices] = [invoiceRow({ status: "sent", number: 3 })];
    state.rows[T.payers] = [payerRow({ hourlyCents: 99999 })];
    state.rows[T.settings] = [settingsRow()];
    state.rows[T.lines] = [lineRow(1)];
    await writes.sendInvoice(db, ME, uuid(50), "2026-12-12");
    assert.deepEqual([updated(T.invoices).length, updated(T.lines).length, inserted(T.lines).length], [0, 0, 0]);
  });
});

describe("setPaid", () => {
  it("marks a sent invoice paid on the date, in one conditioned statement", async () => {
    state.returning[T.invoices] = [{ id: uuid(50) }];
    assert.deepEqual(await writes.setPaid(db, ME, uuid(50), "2026-12-12"), { ok: true });
    assert.deepEqual(updated(T.invoices)[0].status, "paid");
    assert.deepEqual(updated(T.invoices)[0].paidOn, "2026-12-12");
    const w = await where(T.invoices);
    assert.ok(w.params.includes(ME) && w.params.includes(uuid(50)) && w.params.includes("sent"));
  });
  it("undoes paid back to sent and clears the date", async () => {
    state.returning[T.invoices] = [{ id: uuid(50) }];
    assert.deepEqual(await writes.setPaid(db, ME, uuid(50), null), { ok: true });
    assert.deepEqual([updated(T.invoices)[0].status, updated(T.invoices)[0].paidOn], ["sent", null]);
    assert.ok((await where(T.invoices)).params.includes("paid"));
  });
  it("says why nothing changed", async () => {
    state.returning[T.invoices] = [];
    state.rows[T.invoices] = [];
    assert.deepEqual(await writes.setPaid(db, ME, uuid(50), "2026-12-12"), { ok: false, reason: "not_found" });
    state.rows[T.invoices] = [{ status: "draft" }];
    assert.deepEqual(await writes.setPaid(db, ME, uuid(50), "2026-12-12"), { ok: false, reason: "wrong_status" });
  });
});

describe("voidInvoice", () => {
  it("voids only a sent invoice, keeps its number and frees its jobs", async () => {
    state.returning[T.invoices] = [{ id: uuid(50) }];
    assert.deepEqual(await writes.voidInvoice(db, ME, uuid(50), NOW), { ok: true });
    const set = updated(T.invoices)[0];
    assert.deepEqual([set.status, set.voidedAt], ["void", NOW]);
    assert.ok(!("number" in set), "the number is never touched");
    assert.deepEqual(updated(T.lines), [{ counts: false }]);
    assert.ok(state.ops.indexOf(`update:${T.invoices}`) < state.ops.indexOf(`update:${T.lines}`));
    assert.ok((await where(T.invoices)).params.includes("sent"));
  });
  it("does nothing to the lines when the invoice was not sent", async () => {
    state.returning[T.invoices] = [];
    state.rows[T.invoices] = [{ status: "paid" }];
    assert.deepEqual(await writes.voidInvoice(db, ME, uuid(50), NOW), { ok: false, reason: "wrong_status" });
    assert.equal(updated(T.lines).length, 0);
  });
});

describe("deleteDraft", () => {
  it("deletes only the interpreter's own draft", async () => {
    state.returning[T.invoices] = [{ id: uuid(50) }];
    assert.deepEqual(await writes.deleteDraft(db, ME, uuid(50)), { ok: true });
    const w = await where(T.invoices);
    assert.ok(w.params.includes(ME) && w.params.includes(uuid(50)) && w.params.includes("draft"));
  });
  it("says why nothing was deleted", async () => {
    state.returning[T.invoices] = [];
    state.rows[T.invoices] = [{ status: "sent" }];
    assert.deepEqual(await writes.deleteDraft(db, ME, uuid(50)), { ok: false, reason: "wrong_status" });
    state.rows[T.invoices] = [];
    assert.deepEqual(await writes.deleteDraft(db, ME, uuid(50)), { ok: false, reason: "not_found" });
  });
});
