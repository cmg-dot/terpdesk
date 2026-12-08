import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, interpreter, renderWhere, reset, state } from "../availability/harness";
import { ME, uuid } from "./fixtures";
import { toPersonalJobView } from "@/lib/personalJobs";

(globalThis as { React?: typeof React }).React = React;

/** A personal job on a live invoice cannot be edited or deleted; the lock never blocks a database without invoicing. */

type Fn<A extends unknown[], R> = (...args: A) => Promise<R>;
let save: Fn<[Record<string, unknown>], { success: boolean; error?: string }>;
let remove: Fn<[string], { success: boolean; error?: string }>;
const LINES = "interpreter_invoice_lines";
const JOBS = "interpreter_personal_jobs";
const JOB = uuid(101);
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"] as const;
const form = { label: "x", setting: "Medical", startDate: "2026-12-07", startTime: "09:00", endDate: "2026-12-07", endTime: "11:30", timeZone: "America/Los_Angeles", breakMinutes: "", miles: "", roundTrip: false };
const jobRecord = { id: JOB, interpreterId: ME, label: "x", setting: "Medical", startsAt: new Date("2026-12-07T17:00:00Z"), endsAt: new Date("2026-12-07T19:30:00Z"), timeZone: "America/Los_Angeles", breakMinutes: 0, miles: null, roundTrip: false, countedMiles: null, createdAt: new Date(0), updatedAt: new Date(0) };
const writes = (): number => state.updated.length + state.ops.filter((o) => o.startsWith("delete:")).length;
const pgError = (code: string): Error => Object.assign(new Error("pg"), { code });

before(async () => {
  await install();
  const a = (await import("@/app/actions/personalJobs")) as unknown as { savePersonalJob: typeof save; deletePersonalJob: typeof remove };
  save = a.savePersonalJob;
  remove = a.deletePersonalJob;
});
beforeEach(() => { reset(); state.session = interpreter(ME); for (const k of KEYS) delete process.env[k]; });
afterEach(() => { for (const k of KEYS) delete process.env[k]; });
after(() => reset());

describe("an invoiced job", () => {
  it("cannot be edited or deleted while its invoice is a draft, sent or paid, and nothing is written", async () => {
    for (const [line, message] of [
      [{ number: null, status: "draft" }, "This job is on a draft invoice. Remove it from the draft to change it."],
      [{ number: 3, status: "sent" }, "This job is on invoice INV-0003. Void the invoice to change it."],
      [{ number: 12, status: "paid" }, "This job is on paid invoice INV-0012. Set the invoice back to Sent (Undo paid), then void it, to change this job."],
    ] as const) {
      reset();
      state.session = interpreter(ME);
      state.rows[LINES] = [line];
      state.rows[JOBS] = [jobRecord];
      state.returning[JOBS] = [jobRecord];
      assert.deepEqual(await save({ ...form, id: JOB }), { success: false, error: message }, line.status);
      assert.deepEqual(await remove(JOB), { success: false, error: message }, line.status);
      assert.equal(writes(), 0, line.status);
    }
  });
  it("looks only at the interpreter's own live lines for that job", async () => {
    state.rows[LINES] = [{ number: 3, status: "sent" }];
    await remove(JOB);
    const where = state.wheres.find((w) => w.table === LINES);
    assert.ok(where);
    const { sql, params } = await renderWhere(where.condition);
    assert.ok(params.includes(ME) && params.includes(JOB));
    assert.match(sql, /"counts"/);
  });
  it("can be edited and deleted once the invoice is void (a void invoice's lines do not count, so none are found)", async () => {
    state.rows[LINES] = [];
    state.returning[JOBS] = [jobRecord];
    assert.equal((await save({ ...form, id: JOB })).success, true);
    assert.equal((await remove(JOB)).success, true);
  });
  it("never blocks adding a new job", async () => {
    state.rows[LINES] = [{ number: 3, status: "sent" }];
    state.counts[JOBS] = 0;
    assert.equal((await save(form)).success, true);
    assert.ok(!state.ops.includes(`select:${LINES}`));
  });
});

describe("the lock fails open", () => {
  it("proceeds when the invoicing table is missing", async () => {
    state.errors[LINES] = pgError("42P01");
    state.returning[JOBS] = [jobRecord];
    assert.equal((await save({ ...form, id: JOB })).success, true);
    assert.equal((await remove(JOB)).success, true);
  });
  it("proceeds on any other read error, and logs only a code", async () => {
    const quiet = mock.method(console, "error", () => undefined);
    state.failAlways.add(LINES);
    state.returning[JOBS] = [jobRecord];
    assert.equal((await remove(JOB)).success, true);
    const logged = JSON.stringify(quiet.mock.calls.map((c) => c.arguments));
    quiet.mock.restore();
    assert.ok(!logged.includes(JOB) && !logged.includes("INV-"), "no ids or numbers in the log");
  });
});

describe("order of checks", () => {
  it("a lapsed interpreter gets the Pro message first and the lock is not even read", async () => {
    process.env.PRO_ROLLOUT_AT = "2025-01-01T00:00:00Z";
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
    process.env.STRIPE_PRICE_ID = "price_x";
    state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }];
    state.rows[LINES] = [{ number: 3, status: "sent" }];
    const { PRO_LOCK_MESSAGE } = await import("@/lib/subscription/copy");
    assert.deepEqual(await save({ ...form, id: JOB }), { success: false, error: PRO_LOCK_MESSAGE });
    assert.ok(!state.ops.includes(`select:${LINES}`));
  });
});

describe("My work shows which jobs are invoiced", () => {
  it("loadMyWork returns a label per invoiced job, and still loads when invoicing is not set up", async () => {
    const { loadMyWork } = await import("@/lib/myWorkData");
    state.rows[JOBS] = [jobRecord];
    state.rows[LINES] = [{ personalJobId: JOB, number: 3, status: "sent" }, { personalJobId: uuid(102), number: null, status: "draft" }];
    const ok = await loadMyWork();
    assert.ok(ok.status === "ok");
    assert.deepEqual(ok.invoiced, { [JOB]: "INV-0003", [uuid(102)]: "Draft" });
    reset();
    state.session = interpreter(ME);
    state.rows[JOBS] = [jobRecord];
    state.errors[LINES] = pgError("42P01");
    const missing = await loadMyWork();
    assert.ok(missing.status === "ok");
    assert.deepEqual(missing.invoiced, {});
  });
});

describe("PersonalJobRow", () => {
  const draw = async (invoicedLabel?: string): Promise<string> => {
    const { PersonalJobRow } = await import("@/components/myWork/PersonalJobRow");
    const job = toPersonalJobView(jobRecord);
    return renderToStaticMarkup(React.createElement(PersonalJobRow, { job, invoicedLabel, onEdit: () => undefined, onSaved: () => undefined, onCancelEdit: () => undefined, onDelete: async () => null }));
  };
  it("shows Invoiced INV-0003 and no Edit or Delete for an invoiced job", async () => {
    const html = await draw("INV-0003");
    assert.ok(html.includes("Invoiced INV-0003"));
    assert.ok(!/>Edit</.test(html) && !/>Delete</.test(html));
  });
  it("shows Draft invoice for a job on a draft", async () => {
    const html = await draw("Draft");
    assert.ok(html.includes("On a draft invoice"));
    assert.ok(!/>Edit</.test(html) && !/>Delete</.test(html));
  });
  it("keeps Edit and Delete for a job on no invoice", async () => {
    const html = await draw();
    assert.ok(/>Edit</.test(html) && />Delete</.test(html));
    assert.ok(!html.includes("Invoiced"));
  });
});
