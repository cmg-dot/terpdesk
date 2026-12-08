import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";
import { ME, NOW, invoiceRow, jobRow, lineRow, payerRow, settingsRow, uuid } from "./fixtures";
import type * as Writes from "@/lib/invoicing/writes";
import { db } from "@/db";
import { DRAFT_PROBLEMS, SEND_PROBLEMS, ZERO_LINE } from "@/lib/invoicing/copy";
import { lockMessage } from "@/lib/invoicing/lock";
import { draftPreview } from "@/lib/invoicing/preview";
import { toPersonalJobView } from "@/lib/personalJobs";

/** Messages that say what is really wrong and what to do: a job locked by a PAID invoice, and a job that rounds to $0.00. */

let writes: typeof Writes;
before(async () => {
  await install();
  writes = await import("@/lib/invoicing/writes");
});
beforeEach(reset);

const T = { invoices: "interpreter_invoices", lines: "interpreter_invoice_lines", payers: "interpreter_payers", settings: "interpreter_invoice_settings", jobs: "interpreter_personal_jobs" };
/** 20 cents an hour, no minimum, to the minute: one minute is a third of a cent, which rounds to nothing. */
const CHEAP = { hourlyCents: 20, minimumMinutes: 0, roundingMinutes: 1, mileageRateTenths: 0 };

describe("a job on an invoice", () => {
  it("on a paid one, says to set it back to Sent first (voiding a paid invoice is refused)", () => {
    assert.equal(lockMessage({ label: "INV-0012", draft: false, paid: true }), "This job is on paid invoice INV-0012. Set the invoice back to Sent (Undo paid), then void it, to change this job.");
  });
  it("on a sent one or a draft, keeps the messages that were already right", () => {
    assert.equal(lockMessage({ label: "INV-0003", draft: false, paid: false }), "This job is on invoice INV-0003. Void the invoice to change it.");
    assert.equal(lockMessage({ label: "Draft", draft: true, paid: false }), "This job is on a draft invoice. Remove it from the draft to change it.");
  });
});

describe("a job that rounds to $0.00", () => {
  it("has a message that gives the reason and what to do, and no em dash", () => {
    assert.equal(ZERO_LINE, "One of these jobs rounds to $0.00: its billed time at this payer's hourly rate is worth less than half a cent, and no mileage is billed for it. Raise the hourly rate or the minimum time, or leave that job off.");
    assert.deepEqual([DRAFT_PROBLEMS.zero_line, SEND_PROBLEMS.zero_line], [ZERO_LINE, ZERO_LINE]);
  });
  it("is said by the draft builder as the job is ticked, even when other jobs give the invoice a total", () => {
    const jobs = [jobRow(1, 1, 48, { countedMiles: null, miles: null }), jobRow(2, 600)].map(toPersonalJobView);
    assert.equal(draftPreview(CHEAP, jobs, [jobs[0].id]).problem, ZERO_LINE);
    assert.equal(draftPreview(CHEAP, jobs, [jobs[0].id, jobs[1].id]).problem, ZERO_LINE);
    assert.equal(draftPreview(CHEAP, jobs, [jobs[1].id]).problem, null);
  });
  it("is refused by saving a draft, with nothing written", async () => {
    state.rows[T.payers] = [payerRow(CHEAP)];
    state.rows[T.jobs] = [jobRow(1, 1, 48, { countedMiles: null, miles: null }), jobRow(2, 600)];
    state.rows[T.lines] = [];
    assert.deepEqual(await writes.saveDraft(db, ME, { payerId: uuid(1), jobIds: [uuid(101), uuid(102)], now: NOW }), { ok: false, reason: "zero_line" });
    assert.equal(state.inserted.filter((i) => i.table === T.invoices || i.table === T.lines).length, 0);
  });
  it("is refused at Mark sent when the payer's rate was lowered after the draft, taking no number", async () => {
    state.rows[T.invoices] = [invoiceRow({ status: "draft", number: null })];
    state.rows[T.payers] = [payerRow(CHEAP)];
    state.rows[T.settings] = [settingsRow()];
    state.rows[T.lines] = [lineRow(1, { workedMinutes: 1, countedMilesTenths: 0 })];
    assert.deepEqual(await writes.sendInvoice(db, ME, uuid(50), "2026-12-09"), { ok: false, reason: "zero_line" });
    assert.equal(state.updated.length, 0);
  });
});
