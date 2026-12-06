import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, reset, state } from "../availability/harness";
import { ME, NOW, invoiceRow, jobRow, lineRow, payerRow, sentRow, settingsRow, uuid } from "./fixtures";
import { db } from "@/db";

/** The invoicing Server Actions: who may call them, the lapsed-Pro matrix, what they refuse, and what they leave in the audit log. */

type R = { success: boolean; error?: string; fieldErrors?: Record<string, string> } & Record<string, unknown>;
type A = Record<string, (...args: never[]) => Promise<R>>;
let payers: A;
let settings: A;
let invoices: A;
let LOCK: string;

const T = { invoices: "interpreter_invoices", lines: "interpreter_invoice_lines", payers: "interpreter_payers", settings: "interpreter_invoice_settings", jobs: "interpreter_personal_jobs" };
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"] as const;
const turnOn = (): void => {
  process.env.PRO_ROLLOUT_AT = "2025-01-01T00:00:00Z";
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
  process.env.STRIPE_PRICE_ID = "price_x";
};
const lapsed = (): void => { turnOn(); state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }]; };

before(async () => {
  await install();
  (db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).transaction = async (fn) => fn(db);
  payers = (await import("@/app/actions/invoicePayers")) as unknown as A;
  settings = (await import("@/app/actions/invoiceSettings")) as unknown as A;
  invoices = (await import("@/app/actions/invoices")) as unknown as A;
  LOCK = (await import("@/lib/subscription/copy")).PRO_LOCK_MESSAGE;
});
beforeEach(() => { reset(); state.session = interpreter(ME); for (const k of KEYS) delete process.env[k]; });
afterEach(() => { for (const k of KEYS) delete process.env[k]; });
after(() => reset());

const PAYER = { name: "Acme Interpreting LLC", address: "1 Main St", reference: "V-42", hourlyRate: "95", minimumMinutes: "60", roundingMinutes: "15", mileageRate: "0.725", terms: "net_30" };
const SETTINGS = { businessName: "Jo Terp ASL", address: "9 Oak Ave", contact: "jo@example.test", paymentInstructions: "Zelle" };
const writesMade = (): number => state.inserted.length + state.updated.length + state.ops.filter((o) => o.startsWith("delete:")).length;
const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; details: string });
const pgError = (code: string): Error => Object.assign(new Error("pg"), { code });

/** Every action, each called the way a lapsed interpreter would, with the rows it needs to get as far as its own write. */
const calls: Record<string, { run: () => Promise<R>; arrange: () => void }> = {
  savePayer: { run: () => payers.savePayer(PAYER as never), arrange: () => undefined },
  archivePayer: { run: () => payers.archivePayer(uuid(1) as never), arrange: () => { state.returning[T.payers] = [{ id: uuid(1) }]; } },
  saveInvoiceSettings: { run: () => settings.saveInvoiceSettings(SETTINGS as never), arrange: () => undefined },
  saveInvoiceDraft: { run: () => invoices.saveInvoiceDraft({ payerId: uuid(1), jobIds: [uuid(101)] } as never), arrange: () => { state.rows[T.payers] = [payerRow()]; state.rows[T.jobs] = [jobRow(1, 90, 3000)]; } },
  sendInvoiceAction: { run: () => invoices.sendInvoiceAction(uuid(50) as never), arrange: () => { state.rows[T.invoices] = [invoiceRow()]; state.rows[T.payers] = [payerRow()]; state.rows[T.settings] = [settingsRow()]; state.rows[T.lines] = [lineRow(1)]; state.returning[T.settings] = [{ number: 7 }]; state.returning[T.invoices] = [{ id: uuid(50) }]; } },
  voidInvoiceAction: { run: () => invoices.voidInvoiceAction(uuid(50) as never), arrange: () => { state.returning[T.invoices] = [{ id: uuid(50) }]; } },
  markInvoicePaid: { run: () => invoices.markInvoicePaid(uuid(50) as never, "2026-12-02" as never), arrange: () => { state.rows[T.invoices] = [sentRow({ invoiceDate: "2026-12-01" })]; state.returning[T.invoices] = [{ id: uuid(50) }]; } },
  undoInvoicePaid: { run: () => invoices.undoInvoicePaid(uuid(50) as never), arrange: () => { state.returning[T.invoices] = [{ id: uuid(50) }]; } },
  deleteInvoiceDraft: { run: () => invoices.deleteInvoiceDraft(uuid(50) as never), arrange: () => { state.returning[T.invoices] = [{ id: uuid(50) }]; } },
};
const BLOCKED_WHEN_LAPSED = ["savePayer", "archivePayer", "saveInvoiceSettings", "saveInvoiceDraft", "sendInvoiceAction", "voidInvoiceAction"];
const OPEN_WHEN_LAPSED = ["markInvoicePaid", "undoInvoicePaid", "deleteInvoiceDraft"];

describe("who may call", () => {
  it("a signed-out caller and an agency login are refused by every action before anything is read", async () => {
    for (const session of [null, agency()]) for (const [name, c] of Object.entries(calls)) {
      reset();
      state.session = session;
      const r = await c.run();
      assert.equal(r.success, false, name);
      assert.match(String(r.error), /Connect your interpreter profile/, name);
      assert.deepEqual(state.ops, [], name);
    }
  });
});

describe("a lapsed interpreter", () => {
  it("is refused by every action that creates, edits, sends or voids, and nothing is written", async () => {
    for (const name of BLOCKED_WHEN_LAPSED) {
      reset();
      state.session = interpreter(ME);
      lapsed();
      calls[name].arrange();
      const r = await calls[name].run();
      assert.deepEqual([r.success, r.error], [false, LOCK], name);
      assert.equal(writesMade(), 0, name);
    }
  });
  it("can still mark a sent invoice paid, undo it, and delete a draft", async () => {
    for (const name of OPEN_WHEN_LAPSED) {
      reset();
      state.session = interpreter(ME);
      lapsed();
      calls[name].arrange();
      const r = await calls[name].run();
      assert.equal(r.success, true, `${name}: ${r.error}`);
      assert.ok(writesMade() > 0, name);
    }
  });
  it("is not blocked at all while Interpreter Pro is switched off", async () => {
    for (const name of BLOCKED_WHEN_LAPSED) {
      reset();
      state.session = interpreter(ME);
      calls[name].arrange();
      const r = await calls[name].run();
      assert.equal(r.success, true, `${name}: ${r.error}`);
    }
  });
});

describe("another interpreter's invoice, or a bad id", () => {
  it("is one generic not-found message, and writes nothing", async () => {
    state.rows[T.invoices] = [];
    state.returning[T.invoices] = [];
    for (const call of [() => invoices.markInvoicePaid(uuid(50) as never, "2026-12-10" as never), () => invoices.voidInvoiceAction(uuid(50) as never), () => invoices.deleteInvoiceDraft(uuid(50) as never), () => invoices.sendInvoiceAction(uuid(50) as never)]) {
      const r = await call();
      assert.deepEqual([r.success, r.error], [false, "That invoice could not be found."]);
    }
    assert.equal(state.inserted.filter((i) => i.table !== "audit_logs").length + state.updated.filter((u) => u.table === T.lines).length, 0, "the statements are conditioned, so nothing matched");
    reset();
    state.session = interpreter(ME);
    for (const call of [() => invoices.markInvoicePaid("nope" as never, "2026-12-10" as never), () => invoices.voidInvoiceAction("nope" as never), () => invoices.deleteInvoiceDraft("nope" as never), () => invoices.sendInvoiceAction("nope" as never), () => invoices.undoInvoicePaid("nope" as never)]) {
      assert.deepEqual(await call(), { success: false, error: "That invoice could not be found." });
    }
    assert.deepEqual(state.ops, [], "a bad id reads nothing");
  });
  it("a payer that is not theirs is one generic message too", async () => {
    state.returning[T.payers] = [];
    state.rows[T.invoices] = [];
    assert.deepEqual(await payers.archivePayer(uuid(1) as never), { success: false, error: "That payer could not be found." });
    assert.deepEqual(await payers.archivePayer("nope" as never), { success: false, error: "That payer could not be found." });
  });
});

describe("a database without migration 0022", () => {
  it("says not set up yet and breaks nothing", async () => {
    const NOT_READY = "Invoices are not set up on this database yet. Please check back soon.";
    state.errors[T.payers] = pgError("42P01");
    assert.deepEqual(await payers.savePayer(PAYER as never), { success: false, error: NOT_READY });
    reset();
    state.session = interpreter(ME);
    state.errors[T.invoices] = pgError("42P01");
    assert.deepEqual(await invoices.sendInvoiceAction(uuid(50) as never), { success: false, error: NOT_READY });
  });
});

describe("sending", () => {
  it("asks for the business name and address first", async () => {
    calls.sendInvoiceAction.arrange();
    state.rows[T.settings] = [settingsRow({ businessName: "" })];
    assert.deepEqual(await invoices.sendInvoiceAction(uuid(50) as never), { success: false, error: "Add your business name and address under Business details before sending." });
  });
  it("answers with the number it assigned, and audits only the id", async () => {
    calls.sendInvoiceAction.arrange();
    const r = await invoices.sendInvoiceAction(uuid(50) as never);
    assert.deepEqual([r.success, r.number], [true, 7]);
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["invoice_sent", `invoiceId=${uuid(50)}`]]);
  });
  it("says a sent invoice cannot be sent again", async () => {
    calls.sendInvoiceAction.arrange();
    state.rows[T.invoices] = [invoiceRow({ status: "sent" })];
    const r = await invoices.sendInvoiceAction(uuid(50) as never);
    assert.deepEqual([r.success, r.error], [false, "That invoice has already been sent."]);
  });
});

describe("saving a draft", () => {
  it("turns two drafts racing for one job into a message", async () => {
    calls.saveInvoiceDraft.arrange();
    state.writeErrors[T.invoices] = pgError("23505");
    const r = await invoices.saveInvoiceDraft({ payerId: uuid(1), jobIds: [uuid(101)] } as never);
    assert.deepEqual([r.success, r.error], [false, "One of those jobs is already on another invoice. Refresh and choose again."]);
  });
  it("names the limit when there are 2000 invoices", async () => {
    calls.saveInvoiceDraft.arrange();
    state.counts[T.invoices] = 2000;
    const r = await invoices.saveInvoiceDraft({ payerId: uuid(1), jobIds: [uuid(101)] } as never);
    assert.match(String(r.error), /2,000 invoices/);
  });
  it("shows field errors from the form's own parse", async () => {
    const r = await invoices.saveInvoiceDraft({ payerId: "x", jobIds: [] } as never);
    assert.equal(r.success, false);
    assert.ok(r.fieldErrors?.payerId);
    assert.equal(writesMade(), 0);
  });
});

describe("paying", () => {
  it("refuses a date in the future or before the invoice date, as a field error", async () => {
    state.rows[T.invoices] = [sentRow({ invoiceDate: "2026-12-01" })];
    state.returning[T.invoices] = [{ id: uuid(50) }];
    for (const bad of ["2999-01-01", "2026-11-30", "soon"]) {
      const r = await invoices.markInvoicePaid(uuid(50) as never, bad as never);
      assert.equal(r.success, false, bad);
      assert.ok(r.fieldErrors?.paidOn, bad);
    }
    assert.equal(state.updated.length, 0);
  });
  it("only a sent invoice can be marked paid", async () => {
    state.rows[T.invoices] = [invoiceRow()];
    const r = await invoices.markInvoicePaid(uuid(50) as never, "2026-12-10" as never);
    assert.deepEqual([r.success, r.error], [false, "Only a sent invoice can be marked paid."]);
  });
});

describe("payers", () => {
  it("saves a payer and audits only its id, never a name, address or rate", async () => {
    const r = await payers.savePayer(PAYER as never);
    assert.equal(r.success, true);
    assert.deepEqual(state.inserted.find((i) => i.table === T.payers)?.values, { interpreterId: ME, name: "Acme Interpreting LLC", address: "1 Main St", reference: "V-42", hourlyCents: 9500, minimumMinutes: 60, roundingMinutes: 15, mileageRateTenths: 725, terms: "net_30" });
    const log = JSON.stringify(audits());
    for (const secret of ["Acme", "Main St", "V-42", "9500", "725"]) assert.ok(!log.includes(secret), secret);
    assert.deepEqual(audits().map((a) => a.action), ["invoice_payer_saved"]);
  });
  it("refuses a name with an email address and says why, writing nothing", async () => {
    const r = await payers.savePayer({ ...PAYER, name: "Jane Doe jane@example.com" } as never);
    assert.deepEqual([r.success, r.fieldErrors?.name], [false, "Remove the email address or link."]);
    assert.equal(writesMade(), 0);
  });
  it("turns a duplicate name into a field error", async () => {
    state.writeErrors[T.payers] = pgError("23505");
    const r = await payers.savePayer(PAYER as never);
    assert.deepEqual([r.success, r.fieldErrors?.name], [false, "You already have a payer with that name."]);
  });
  it("is limited to 50 payers", async () => {
    state.counts[T.payers] = 50;
    const r = await payers.savePayer(PAYER as never);
    assert.deepEqual([r.success, r.error], [false, "You have reached the limit of 50 payers. Delete or archive one to add more."]);
  });
  it("will not archive a payer that has draft invoices", async () => {
    state.rows[T.invoices] = [{ id: uuid(50) }];
    state.counts[T.invoices] = 1;
    state.returning[T.payers] = [{ id: uuid(1) }];
    const r = await payers.archivePayer(uuid(1) as never);
    assert.deepEqual([r.success, r.error], [false, "This payer has draft invoices. Send or delete them first."]);
    assert.equal(state.updated.filter((u) => u.table === T.payers).length, 0);
  });
  it("will not delete a payer that has invoices", async () => {
    state.counts[T.invoices] = 2;
    const r = await payers.deletePayer(uuid(1) as never);
    assert.deepEqual([r.success, r.error], [false, "This payer has invoices. Archive it instead."]);
    assert.ok(!state.ops.includes(`delete:${T.payers}`));
  });
});

describe("business details", () => {
  it("saves them and audits only that it happened", async () => {
    const r = await settings.saveInvoiceSettings(SETTINGS as never);
    assert.equal(r.success, true);
    assert.deepEqual(audits().map((a) => a.action), ["invoice_settings_saved"]);
    assert.ok(!JSON.stringify(audits()).includes("Jo Terp"));
    const row = state.inserted.find((i) => i.table === T.settings)?.values as Record<string, unknown>;
    assert.ok(!("nextNumber" in row), "the counter is never set from the browser");
  });
});

describe("the payer cap", () => {
  it("counts only payers that are not archived, so archiving one makes room", async () => {
    await payers.savePayer(PAYER as never);
    const where = state.wheres.find((w) => w.table === T.payers);
    assert.ok(where);
    const { renderWhere } = await import("../availability/harness");
    assert.match((await renderWhere(where.condition)).sql, /"archived_at" is null/);
  });
});
