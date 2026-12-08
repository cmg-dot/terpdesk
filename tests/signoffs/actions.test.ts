import { afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { agency, install, interpreter, reset, state } from "../availability/harness";
import { ALREADY_SIGNED, HOURS_LOCKED, NOT_STARTED, REMOVE_LOCKED_DRAFT, REMOVE_LOCKED_INVOICE } from "@/lib/signoffs/copy";

/** Capturing and removing a sign-off, the hours it locks on the job, and the route that serves its pictures. */

type Result = { success: boolean; error?: string; fieldErrors?: Record<string, string>; signoff?: { signerName: string } };
let capture: (input: unknown) => Promise<Result>;
let remove: (jobId: string) => Promise<Result>;
let save: (input: Record<string, unknown>) => Promise<Result>;
let image: (req: Request, ctx: { params: { kind: string; id: string; who: string } }) => Promise<Response>;
let png: string;

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const JOB = "00000000-0000-4000-8000-000000000101";
const S = "interpreter_job_signoffs";
const JOBS = "interpreter_personal_jobs";
const LINES = "interpreter_invoice_lines";
const NOT_ALLOWED_LINK = "Connect your interpreter profile";
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"] as const;
const lapsed = () => {
  process.env.PRO_ROLLOUT_AT = "2025-01-01T00:00:00Z";
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
  process.env.STRIPE_PRICE_ID = "price_x";
  state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }];
};
const jobRecord = (over: Record<string, unknown> = {}) => ({
  id: JOB, interpreterId: ME, label: "Dr. Smith private", setting: "Medical", startsAt: new Date("2026-12-07T17:00:00Z"), endsAt: new Date("2026-12-07T19:30:00Z"),
  timeZone: "America/Los_Angeles", breakMinutes: 0, miles: null, roundTrip: false, countedMiles: null, createdAt: new Date(0), updatedAt: new Date(0), ...over,
});
const signoffRow = () => ({
  id: "s-1", personalJobId: JOB, signerName: "Pat Lee", interpreterName: "", signedAt: new Date("2026-12-07T19:35:00Z"), startsAt: new Date("2026-12-07T17:00:00Z"),
  endsAt: new Date("2026-12-07T19:30:00Z"), breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "Medical",
});
const shownHours = { startsAt: "2026-12-07T17:00:00.000Z", endsAt: "2026-12-07T19:30:00.000Z", breakMinutes: 0, timeZone: "America/Los_Angeles", setting: "Medical" };
const input = (over: Record<string, unknown> = {}) => ({ jobId: JOB, signerName: "Pat Lee", staffConfirmed: true, signerSignature: png, interpreterName: "", interpreterSignature: png, shownHours, ...over });
const form = { label: "x", setting: "Medical", startDate: "2026-12-07", startTime: "09:00", endDate: "2026-12-07", endTime: "11:30", timeZone: "America/Los_Angeles", breakMinutes: "", miles: "", roundTrip: false };
const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; details: string });

before(async () => {
  await install();
  // The capture runs in a transaction; the harness has none, so it runs on the same fake.
  const fake = (await import("@/db")).db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> };
  fake.transaction = async (fn) => fn(fake);
  png = `data:image/png;base64,${(await sharp({ create: { width: 300, height: 100, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } } }).png().toBuffer()).toString("base64")}`;
  const a = await import("@/app/actions/jobSignoff");
  capture = a.captureJobSignoff as unknown as typeof capture;
  remove = a.removeJobSignoff as unknown as typeof remove;
  save = (await import("@/app/actions/personalJobs")).savePersonalJob as unknown as typeof save;
  image = (await import("@/app/api/my-work/signoffs/[kind]/[id]/[who]/route")).GET as unknown as typeof image;
});
beforeEach(() => {
  reset();
  state.session = interpreter(ME);
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => { for (const k of KEYS) delete process.env[k]; });

describe("capturing", () => {
  it("is for the interpreter themselves: agency staff or nobody is refused before anything is read", async () => {
    state.session = agency();
    assert.match((await capture(input())).error ?? "", new RegExp(NOT_ALLOWED_LINK));
    state.session = null;
    assert.match((await capture(input())).error ?? "", new RegExp(NOT_ALLOWED_LINK));
    assert.deepEqual(state.ops, []);
  });
  it("needs Interpreter Pro", async () => {
    lapsed();
    const r = await capture(input());
    assert.equal(r.success, false);
    assert.ok(!state.ops.includes(`insert:${S}`));
  });
  it("refuses a form with something missing, and someone else's job", async () => {
    assert.equal((await capture(input({ staffConfirmed: false }))).fieldErrors?.staffConfirmed, "Tick the box to confirm the signer is staff of the organization.");
    state.rows[JOBS] = [];
    assert.equal((await capture(input())).error, "That job could not be found.");
    assert.ok(!state.ops.includes(`insert:${S}`));
  });
  it("refuses a job that has not started", async () => {
    state.rows[JOBS] = [jobRecord({ startsAt: new Date(Date.now() + 3_600_000), endsAt: new Date(Date.now() + 7_200_000) })];
    assert.equal((await capture(input())).error, NOT_STARTED);
  });
  it("saves it, audits the job id only, and answers with the sign-off", async () => {
    state.rows[JOBS] = [jobRecord()];
    state.rows[S] = [signoffRow()];
    state.returning[S] = [{ id: "s-1" }];
    const r = await capture(input());
    assert.equal(r.success, true);
    assert.equal(r.signoff?.signerName, "Pat Lee");
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["personal_job_signed", `jobId=${JOB}`]]);
  });
  it("refuses a second sign-off for the job", async () => {
    state.rows[JOBS] = [jobRecord()];
    state.writeErrors[S] = Object.assign(new Error("dup"), { code: "23505" });
    assert.equal((await capture(input())).error, ALREADY_SIGNED);
  });
});

describe("removing", () => {
  it("stays open to a lapsed interpreter, and is refused while the job is invoiced", async () => {
    lapsed();
    state.rows[LINES] = [{ number: null, status: "draft" }];
    assert.equal((await remove(JOB)).error, REMOVE_LOCKED_DRAFT);
    state.rows[LINES] = [{ number: 7, status: "sent" }];
    assert.equal((await remove(JOB)).error, REMOVE_LOCKED_INVOICE);
    state.rows[LINES] = [];
    state.returning[S] = [{ id: "s-1" }];
    assert.deepEqual(await remove(JOB), { success: true });
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["personal_job_signoff_removed", `jobId=${JOB}`]]);
  });
  it("refuses a malformed id without asking the database", async () => {
    assert.equal((await remove("nope")).success, false);
    assert.deepEqual(state.ops, []);
  });
});

describe("the hours a sign-off locks", () => {
  const signedJob = () => {
    state.rows[LINES] = [];
    state.rows[S] = [signoffRow()];
    state.rows[JOBS] = [jobRecord()];
    state.returning[JOBS] = [jobRecord()];
  };
  it("lets the miles and the label change", async () => {
    signedJob();
    assert.equal((await save({ ...form, id: JOB, miles: "12", label: "renamed" })).success, true);
  });
  it("refuses a change to the break, the time zone, the times or the setting", async () => {
    for (const change of [{ breakMinutes: "15" }, { timeZone: "America/Denver" }, { endTime: "12:00" }, { setting: "Legal" }]) {
      signedJob();
      assert.deepEqual(await save({ ...form, ...change, id: JOB }), { success: false, error: HOURS_LOCKED }, JSON.stringify(change));
      assert.equal(state.updated.length, 0);
    }
  });
});

describe("the picture route", () => {
  const get = (kind: string, id: string, who: string) => image(new Request("http://x"), { params: { kind, id, who } });
  it("serves the interpreter's own picture, never cached", async () => {
    state.rows[S] = [{ signerPng: Buffer.from("PNGDATA").toString("base64"), interpreterPng: "" }];
    const r = await get("job", JOB, "signer");
    assert.equal(r.status, 200);
    assert.equal(Buffer.from(await r.arrayBuffer()).toString(), "PNGDATA");
    assert.equal(r.headers.get("content-type"), "image/png");
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  });
  it("answers everything else with the same bare 404", async () => {
    for (const [kind, id, who] of [["job", JOB, "signer"], ["nope", JOB, "signer"], ["job", JOB, "boss"], ["job", "not-a-uuid", "signer"], ["line", JOB, "interpreter"]]) {
      const r = await get(kind, id, who);
      assert.equal(r.status, 404, `${kind}/${id}/${who}`);
      assert.equal((await r.arrayBuffer()).byteLength, 0);
    }
  });
  it("is 401 when signed out", async () => {
    state.session = null;
    assert.equal((await get("job", JOB, "signer")).status, 401);
  });
});
