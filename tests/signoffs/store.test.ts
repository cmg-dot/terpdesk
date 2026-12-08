import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, renderWhere, reset, state } from "../availability/harness";
import type * as Store from "@/lib/signoffs/store";
import type { PersonalJobView } from "@/lib/personalJobs";

/** Reading and writing sign-offs: always the signed-in interpreter's own, failing open when the table is missing. */

let store: typeof Store;
let db: Parameters<typeof Store.insertSignoff>[0];
before(async () => {
  await install();
  store = await import("@/lib/signoffs/store");
  db = (await import("@/db")).db as unknown as typeof db;
});
beforeEach(reset);

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const JOB = "5c1d7f0e-8a2b-4c3d-9e4f-1a2b3c4d5e6f";
const S = "interpreter_job_signoffs";
const LINE_S = "interpreter_invoice_line_signoffs";
const missing = () => Object.assign(new Error("relation does not exist"), { code: "42P01" });
const row = (over: Record<string, unknown> = {}) => ({
  id: "s-1", personalJobId: JOB, signerName: "Pat Lee", interpreterName: "", signedAt: new Date("2026-12-09T23:04:00Z"),
  startsAt: new Date("2026-12-09T21:30:00Z"), endsAt: new Date("2026-12-09T23:00:00Z"), breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "Medical", ...over,
});
const job: PersonalJobView = {
  id: JOB, label: "Dr. Smith, private", setting: "Medical", startsAt: "2026-12-09T21:30:00.000Z", endsAt: "2026-12-09T23:00:00.000Z", timeZone: "America/Los_Angeles",
  breakMinutes: 15, miles: 4, roundTrip: true, countedMiles: 8, workedMinutes: 75,
};
const data = { jobId: JOB, signerName: "Pat Lee", staffConfirmed: true as const, signerPng: Buffer.from("signer-png"), interpreterName: "Morgan Vale", interpreterPng: Buffer.from("interp-png"), shownHours: { startsAt: job.startsAt, endsAt: job.endsAt, breakMinutes: 15, timeZone: job.timeZone, setting: "Medical" } };

describe("reading", () => {
  it("keys the interpreter's sign-offs by job, never reads the pictures, and scopes to the interpreter", async () => {
    state.rows[S] = [row()];
    const all = await store.readJobSignoffs(ME);
    assert.deepEqual(all[JOB], { id: "s-1", jobId: JOB, signerName: "Pat Lee", interpreterName: "", signedAt: "2026-12-09T23:04:00.000Z", hours: { startsAt: "2026-12-09T21:30:00.000Z", endsAt: "2026-12-09T23:00:00.000Z", breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "Medical" } });
    const fields = state.selects.find((s) => s.table === S)?.fields ?? [];
    assert.ok(!fields.includes("signerPng") && !fields.includes("interpreterPng"), fields.join(","));
    assert.ok((await renderWhere(state.wheres[0].condition)).params.includes(ME));
  });
  it("treats a database without the table as having no sign-offs", async () => {
    state.errors[S] = missing();
    assert.deepEqual(await store.readJobSignoffs(ME), {});
    assert.equal(await store.readJobSignoff(ME, JOB), null);
  });
  it("reads one job's sign-off for this interpreter only", async () => {
    state.rows[S] = [row()];
    assert.equal((await store.readJobSignoff(ME, JOB))?.signerName, "Pat Lee");
    const params = (await renderWhere(state.wheres[0].condition)).params;
    assert.ok(params.includes(ME) && params.includes(JOB));
  });
});

describe("taking one", () => {
  it("copies the job's hours and never its label, and stores the pictures as base64", async () => {
    state.returning[S] = [{ id: "s-9" }];
    assert.deepEqual(await store.insertSignoff(db, ME, job, data), { ok: true, id: "s-9" });
    const v = state.inserted.find((i) => i.table === S)?.values as Record<string, unknown>;
    assert.deepEqual([v.interpreterId, v.personalJobId, v.signerName, v.interpreterName, v.breakMinutes, v.timeZone, v.setting], [ME, JOB, "Pat Lee", "Morgan Vale", 15, "America/Los_Angeles", "Medical"]);
    assert.deepEqual([(v.startsAt as Date).toISOString(), (v.endsAt as Date).toISOString()], [job.startsAt, job.endsAt]);
    assert.deepEqual([v.signerPng, v.interpreterPng], [Buffer.from("signer-png").toString("base64"), Buffer.from("interp-png").toString("base64")]);
    assert.ok(!JSON.stringify(v).includes("Dr. Smith"));
    assert.ok(!("signedAt" in v), "the time is the database's");
  });
  it("answers already_signed when the job has one (two tabs at once)", async () => {
    state.writeErrors[S] = Object.assign(new Error("dup"), { code: "23505" });
    assert.deepEqual(await store.insertSignoff(db, ME, job, data), { ok: false, reason: "already_signed" });
  });
});

describe("removing one", () => {
  it("is refused while the job is on a draft, or a sent or paid invoice, and deletes nothing", async () => {
    state.rows[S] = [row()];
    for (const [line, reason] of [[{ number: null, status: "draft" }, "on_draft"], [{ number: 3, status: "sent" }, "on_invoice"], [{ number: 4, status: "paid" }, "on_invoice"]] as const) {
      state.rows.interpreter_invoice_lines = [line];
      assert.deepEqual(await store.removeSignoff(db, ME, JOB), { ok: false, reason });
    }
    assert.ok(!state.ops.includes(`delete:${S}`));
  });
  it("deletes this interpreter's sign-off for the job", async () => {
    state.rows.interpreter_invoice_lines = [];
    state.returning[S] = [{ id: "s-1" }];
    assert.deepEqual(await store.removeSignoff(db, ME, JOB), { ok: true });
    const del = state.wheres.filter((w) => w.table === S).pop();
    assert.ok(del);
    const params = (await renderWhere(del.condition)).params;
    assert.ok(params.includes(ME) && params.includes(JOB));
    state.returning[S] = [];
    assert.deepEqual(await store.removeSignoff(db, ME, JOB), { ok: false, reason: "not_found" });
  });
});

describe("the pictures", () => {
  it("of a job's sign-off: the chosen picture, for this interpreter only", async () => {
    state.rows[S] = [{ signerPng: Buffer.from("A").toString("base64"), interpreterPng: Buffer.from("B").toString("base64") }];
    assert.deepEqual(await store.signoffImage(ME, "job", JOB, "signer"), Buffer.from("A"));
    assert.deepEqual(await store.signoffImage(ME, "job", JOB, "interpreter"), Buffer.from("B"));
    assert.ok((await renderWhere(state.wheres[0].condition)).params.includes(ME));
  });
  it("of a frozen line: found through the invoice, which must be this interpreter's", async () => {
    state.rows[LINE_S] = [{ signerPng: Buffer.from("C").toString("base64"), interpreterPng: Buffer.from("D").toString("base64") }];
    assert.deepEqual(await store.signoffImage(ME, "line", JOB, "signer"), Buffer.from("C"));
    const params = (await renderWhere(state.wheres.find((w) => w.table === LINE_S)?.condition)).params;
    assert.ok(params.includes(ME) && params.includes(JOB));
  });
  it("is nothing when there is none, or the table is missing", async () => {
    assert.equal(await store.signoffImage(ME, "job", JOB, "signer"), null);
    state.errors[S] = missing();
    assert.equal(await store.signoffImage(ME, "job", JOB, "signer"), null);
  });
});
