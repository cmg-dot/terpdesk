import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { agency, install, interpreter, reset, state } from "../availability/harness";
import { ME, invoiceRow, lineRow, payerRow, sentRow, uuid } from "./fixtures";

/** The PDF download: the interpreter's own non-draft invoices only, one identical 404 for everything else, never cached. */

type Get = (req: Request, ctx: { params: { id: string } }) => Promise<Response>;
let get: Get;
const T = { invoices: "interpreter_invoices", lines: "interpreter_invoice_lines", payers: "interpreter_payers" };
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"] as const;
const call = (id: string): Promise<Response> => get(new Request(`http://localhost/api/my-work/invoices/${id}/pdf`), { params: { id } });
const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; details: string });
const pgError = (code: string): Error => Object.assign(new Error("pg"), { code });

before(async () => {
  await install();
  get = ((await import("@/app/api/my-work/invoices/[id]/pdf/route")) as unknown as { GET: Get }).GET;
});
beforeEach(() => { reset(); state.session = interpreter(ME); for (const k of KEYS) delete process.env[k]; });
afterEach(() => { for (const k of KEYS) delete process.env[k]; });
after(() => reset());

const sent = (over: Record<string, unknown> = {}) => {
  state.rows[T.invoices] = [sentRow(over)];
  state.rows[T.lines] = [lineRow(1), lineRow(2)];
  state.rows[T.payers] = [payerRow()];
};

describe("who may download", () => {
  it("signed out is 401 and an agency login is 403, with no body", async () => {
    state.session = null;
    assert.equal((await call(uuid(50))).status, 401);
    state.session = agency();
    assert.equal((await call(uuid(50))).status, 403);
    assert.ok(!state.ops.includes(`select:${T.invoices}`));
  });
});

describe("what it answers 404 to", () => {
  it("a draft, an unknown id, another interpreter's invoice, a malformed id and a database without invoicing: all the same bare 404", async () => {
    const answers: Response[] = [];
    state.rows[T.invoices] = [invoiceRow()];
    answers.push(await call(uuid(50)));
    reset(); state.session = interpreter(ME);
    answers.push(await call(uuid(50)));
    answers.push(await call("not-a-uuid"));
    reset(); state.session = interpreter(ME);
    state.errors[T.invoices] = pgError("42P01");
    answers.push(await call(uuid(50)));
    for (const r of answers) {
      assert.equal(r.status, 404);
      assert.equal(await r.text(), "");
      assert.equal(r.headers.get("cache-control"), "private, no-store");
    }
    assert.deepEqual(audits(), []);
  });
});

describe("a sent, paid or void invoice", () => {
  it("is a PDF download that never caches and names the file by its number only", async () => {
    for (const status of ["sent", "paid", "void"]) {
      reset(); state.session = interpreter(ME);
      sent({ status, paidOn: status === "paid" ? "2026-12-12" : null, voidedAt: status === "void" ? new Date() : null });
      const r = await call(uuid(50));
      assert.equal(r.status, 200, status);
      assert.equal(r.headers.get("content-type"), "application/pdf");
      assert.equal(r.headers.get("content-disposition"), 'attachment; filename="invoice-INV-0003.pdf"');
      assert.equal(r.headers.get("cache-control"), "private, no-store, max-age=0");
      assert.equal(r.headers.get("x-content-type-options"), "nosniff");
      assert.equal(r.headers.get("referrer-policy"), "no-referrer");
      const bytes = new Uint8Array(await r.arrayBuffer());
      assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1);
      assert.equal(r.headers.get("content-length"), String(bytes.length));
    }
  });
  it("writes one audit row with the invoice id only", async () => {
    sent();
    await call(uuid(50));
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["personal_invoice_downloaded", `invoiceId=${uuid(50)}`]]);
    assert.ok(!JSON.stringify(audits()).includes("Frozen"));
  });
  it("is scoped to the signed-in interpreter in the query", async () => {
    sent();
    await call(uuid(50));
    assert.ok(state.wheres.some((w) => w.table === T.invoices));
  });
  it("is still available to a lapsed interpreter", async () => {
    process.env.PRO_ROLLOUT_AT = "2025-01-01T00:00:00Z";
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
    process.env.STRIPE_PRICE_ID = "price_x";
    state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }];
    sent();
    assert.equal((await call(uuid(50))).status, 200);
  });
  it("answers a bare 500 and logs a code only when drawing fails", async () => {
    sent();
    state.failAlways.add(T.lines);
    const quiet = mock.method(console, "error", () => undefined);
    const r = await call(uuid(50));
    const logged = JSON.stringify(quiet.mock.calls.map((c) => c.arguments));
    quiet.mock.restore();
    assert.equal(r.status, 500);
    assert.ok(!logged.includes("Frozen"));
  });
});
