import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { install, interpreter, reset, state } from "../availability/harness";
import { ME, lineRow, payerRow, sentRow, uuid } from "../invoicing/fixtures";

(globalThis as { React?: typeof React }).React = React;

/** Review findings 1 to 6: a sign-off is never silently dropped, it confirms what the signer saw, and it is not lost to a stray tap. */

type Fake = { execute: (q: unknown) => Promise<unknown>; transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> };
let fake: Fake;
let png: string;
const read = (...p: string[]) => readFileSync(join(process.cwd(), ...p), "utf8");
const JOB = uuid(101);
const T = { jobs: "interpreter_personal_jobs", lines: "interpreter_invoice_lines", lineS: "interpreter_invoice_line_signoffs", jobS: "interpreter_job_signoffs", invoices: "interpreter_invoices", payers: "interpreter_payers" };
const shown = { startsAt: "2026-12-07T17:00:00.000Z", endsAt: "2026-12-07T19:30:00.000Z", breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "Medical" };
const jobRecord = (over: Record<string, unknown> = {}) => ({
  id: JOB, interpreterId: ME, label: "x", setting: "Medical", startsAt: new Date(shown.startsAt), endsAt: new Date(shown.endsAt), timeZone: shown.timeZone, breakMinutes: 0,
  miles: null, roundTrip: false, countedMiles: null, createdAt: new Date(0), updatedAt: new Date(0), ...over,
});
const capture = async (over: Record<string, unknown> = {}) => {
  const { captureJobSignoff } = await import("@/app/actions/jobSignoff");
  return captureJobSignoff({ jobId: JOB, signerName: "Pat Lee", staffConfirmed: true, signerSignature: png, interpreterSignature: png, shownHours: shown, ...over });
};
const missing = () => Object.assign(new Error("relation does not exist"), { code: "42P01" });

before(async () => {
  await install();
  fake = (await import("@/db")).db as unknown as Fake;
  fake.transaction = async (fn) => fn(fake);
  png = `data:image/png;base64,${(await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer()).toString("base64")}`;
});
beforeEach(() => {
  reset();
  state.session = interpreter(ME);
  fake.execute = async () => [];
});

describe("1. is this database ready for sign-offs", () => {
  it("answers from to_regclass on the table's plain name (the same search path as every other query)", async () => {
    const { signoffTablesReady } = await import("@/lib/signoffs/store");
    const { PgDialect } = await import("drizzle-orm/pg-core");
    let asked = "";
    fake.execute = async (q) => { asked = new PgDialect().sqlToQuery(q as never).sql; return [{ ready: true }]; };
    assert.equal(await signoffTablesReady(), true);
    assert.match(asked, /to_regclass\('interpreter_invoice_line_signoffs'\)/);
    fake.execute = async () => [{ ready: false }];
    assert.equal(await signoffTablesReady(), false);
  });
  it("throws on any other error, so the send fails instead of going out without its sign-offs", async () => {
    const { signoffTablesReady } = await import("@/lib/signoffs/store");
    fake.execute = async () => { throw new Error("connection reset"); };
    await assert.rejects(() => signoffTablesReady());
    const { sendInvoiceAction } = await import("@/app/actions/invoices");
    const r = await sendInvoiceAction(uuid(50));
    assert.equal(r.success, false);
    assert.ok(!state.updated.some((u) => u.table === T.invoices), "no number was taken");
  });
});

describe("2. reading a sent invoice's sign-offs", () => {
  it("fails open only when the table is missing; any other error stops the read, so no PDF goes out without them", async () => {
    const { readLineSignoffs } = await import("@/lib/signoffs/store");
    state.errors[T.lineS] = missing();
    assert.deepEqual(await readLineSignoffs(["l-1"]), {});
    state.errors[T.lineS] = new Error("statement timeout");
    await assert.rejects(() => readLineSignoffs(["l-1"]));
    state.rows[T.invoices] = [sentRow({ id: uuid(50) })];
    state.rows[T.lines] = [lineRow(1)];
    state.rows[T.payers] = [payerRow()];
    const { readInvoice } = await import("@/lib/invoicing/store");
    await assert.rejects(() => readInvoice(ME, uuid(50)));
  });
});

describe("3. a sign-off confirms the hours the signer saw", () => {
  it("is refused when the job's hours changed after the screen opened (another device), and nothing is saved", async () => {
    const { HOURS_CHANGED } = await import("@/lib/signoffs/copy");
    state.rows[T.jobs] = [jobRecord({ endsAt: new Date("2026-12-07T20:00:00Z") })];
    assert.deepEqual(await capture(), { success: false, error: HOURS_CHANGED });
    assert.ok(!state.ops.includes(`insert:${T.jobS}`));
  });
  it("needs the hours that were shown", async () => {
    const r = await capture({ shownHours: undefined });
    assert.equal(r.success, false);
  });
  it("reads the job locked for the save, so an edit cannot slip between the check and the insert", () => {
    assert.match(read("src", "app", "actions", "jobSignoff.ts"), /\.for\("update"\)/);
    assert.match(read("src", "components", "myWork", "useSignoffCapture.ts"), /shownHours:/);
  });
});

describe("4. removing a sign-off asks first", () => {
  it("has a confirm step, like Delete", async () => {
    // The remove confirm lives with the sign-off details now.
    const src = read("src", "components", "myWork", "SignoffStatus.tsx");
    assert.match(src, /confirmingRemove/);
    const { REMOVE_CONFIRM } = await import("@/lib/signoffs/copy");
    assert.equal(REMOVE_CONFIRM, "Remove this sign-off? It cannot be taken again once the signer has left.");
    assert.match(src, /\{REMOVE_CONFIRM\}/);
    assert.match(src, />\s*\{removingSignoff \? "Removing\.\.\." : "Yes, remove"\}/);
  });
});

describe("5. a scrollbar is not a rotated phone", () => {
  it("clears only for a real change of size (24 px or more), not a scrollbar appearing", async () => {
    const { shouldRefit } = await import("@/lib/signaturePadRules");
    const before = { width: 640, height: 220 };
    assert.equal(shouldRefit(before, { width: 623, height: 220 }), false, "a classic scrollbar, about 17 px");
    assert.equal(shouldRefit(before, { width: 640, height: 220 }), false);
    assert.equal(shouldRefit(before, { width: 356, height: 220 }), true, "a phone turned");
    assert.equal(shouldRefit(before, { width: 640, height: 180 }), true);
    assert.equal(shouldRefit(null, { width: 640, height: 220 }), true, "the first measure");
    assert.match(read("src", "components", "ui", "SignaturePad.tsx"), /shouldRefit\(/);
    // The stable gutter now comes from the shared Sheet's scrolling body, which the sign-off sheet uses.
    assert.match(read("src", "components", "ui", "Sheet.tsx"), /\[scrollbar-gutter:stable\]/);
    assert.match(read("src", "components", "myWork", "SignoffSheet.tsx"), /<Sheet open/);
  });
});

describe("6. no sign-off for a job already on a sent or paid invoice", () => {
  it("is refused with why, because the sent invoice cannot carry it", async () => {
    const { sentWithoutSignoff } = await import("@/lib/signoffs/copy");
    state.rows[T.jobs] = [jobRecord()];
    state.rows[T.lines] = [{ number: 3, status: "sent" }];
    assert.deepEqual(await capture(), { success: false, error: sentWithoutSignoff("INV-0003") });
    assert.ok(sentWithoutSignoff("INV-0003").includes("INV-0003"));
    assert.ok(!state.ops.includes(`insert:${T.jobS}`));
  });
  it("is still allowed for a job on a draft (it prints when the draft is sent)", async () => {
    state.rows[T.jobs] = [jobRecord()];
    state.rows[T.lines] = [{ number: null, status: "draft" }];
    state.returning[T.jobS] = [{ id: "s-1" }];
    await capture();
    assert.ok(state.ops.includes(`insert:${T.jobS}`));
  });
  it("is not offered on the card of a sent or paid job, and is on a drafted one", async () => {
    const { PersonalJobRow } = await import("@/components/myWork/PersonalJobRow");
    const job = { id: JOB, label: "", setting: "", startsAt: shown.startsAt, endsAt: shown.endsAt, timeZone: shown.timeZone, breakMinutes: 0, miles: null, roundTrip: false, countedMiles: null, workedMinutes: 150 };
    const draw = (invoicedLabel: string) => renderToStaticMarkup(React.createElement(PersonalJobRow, { job, invoicedLabel, signable: true, signoff: null, onEdit: () => undefined, onSaved: () => undefined, onCancelEdit: () => undefined, onDelete: async () => null }));
    assert.ok(!draw("INV-0003").includes("Get sign-off"));
    assert.ok(draw("Draft").includes("Get sign-off"));
  });
});
