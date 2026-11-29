import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, renderWhere, reset, state } from "../availability/harness";

type Fn<A extends unknown[], R> = (...args: A) => Promise<R>;
type SaveResult = { success: true; expense: { id: string; amountCents: number; link: string } } | { success: false; error: string; fieldErrors?: Record<string, string> };
type Plain = { success: boolean; error?: string };
type Miles = { status: string; items?: { date: string; miles: number }[]; approved?: { date: string; miles: number }[] };
type Loaded = { status: string; expenses?: unknown[]; jobs?: { key: string; kind: string; date: string }[]; miles?: { agency: Miles; personal: Miles }; today?: string };

let load: Fn<[], Loaded>;
let save: Fn<[Record<string, unknown>], SaveResult>;
let remove: Fn<[string], Plain>;
let GET: (request: Request) => Promise<Response>;

before(async () => {
  await install();
  const actions = (await import("@/app/actions/expenses")) as unknown as { loadMyExpenses: typeof load; saveExpense: typeof save; deleteExpense: typeof remove };
  ({ loadMyExpenses: load, saveExpense: save, deleteExpense: remove } = actions);
  GET = ((await import("@/app/api/my-work/expenses/export/route")) as { GET: typeof GET }).GET;
});
beforeEach(reset);

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const ID = "7a08c616-3ea4-477d-ad5c-b0b0cdf643b4";
const JOB = "9b1d8e52-5b14-4f7e-8f55-0c9f3a1f6a11";
const REQ = "c1c1c1c1-c1c1-4c1c-8c1c-c1c1c1c1c1c1";
const TABLE = "interpreter_expenses";
const PERSONAL = "interpreter_personal_jobs";
const SECRET = "Okafor oncology";
const form = { spentOn: "2025-05-01", category: "parking_tolls", amount: "18.50", description: SECRET, link: "" };
const row = (over: Record<string, unknown> = {}) => ({
  id: ID, interpreterId: ME, spentOn: "2025-05-01", category: "parking_tolls", amountCents: 1850, description: SECRET, personalJobId: null, requestId: null, createdAt: new Date(0), updatedAt: new Date(0), ...over,
});
const job = (startsAt: string, over: Record<string, unknown> = {}) => ({
  id: JOB, interpreterId: ME, label: "Visit", setting: null, startsAt: new Date(startsAt), endsAt: new Date(new Date(startsAt).getTime() + 3_600_000),
  timeZone: "America/Los_Angeles", breakMinutes: 0, miles: "12.0", roundTrip: false, countedMiles: "12.0", ...over,
});
const booking = (startsAt: string, hours: Record<string, unknown> | null = { status: "approved", miles: 31, approvedMileage: 30.5, interpreterId: ME }) => ({
  offerId: "o1", requestId: REQ, title: "Secret Client Clinic", createdAt: new Date(startsAt),
  data: { details: { timeZone: "America/Los_Angeles" }, schedule: { startsAt }, ...(hours ? { hoursSubmissions: { 1: hours } } : {}) },
});
const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; details: string });
const pgError = (code: string): Error => Object.assign(new Error("pg"), { code });
const mine = () => { state.session = interpreter(ME); };
const insertedRow = () => state.inserted.find((i) => i.table === TABLE)?.values as Record<string, unknown>;

describe("who may use the expense actions", () => {
  it("only a signed-in interpreter linked to a profile; nothing is read or written otherwise", async () => {
    assert.equal((await save(form)).success, false);
    assert.equal((await remove(ID)).success, false);
    assert.deepEqual(await load(), { status: "not_linked" });
    state.session = agency();
    assert.equal((await save(form)).success, false);
    assert.deepEqual(await load(), { status: "not_linked" });
    state.session = { user: { id: "login-1", role: "interpreter", interpreterId: null } };
    assert.equal((await save(form)).success, false);
    assert.deepEqual(state.ops, []);
  });
});

describe("saveExpense", () => {
  it("adds whole cents for the session's interpreter whatever the form says, and audits only the id", async () => {
    mine();
    const result = await save({ ...form, interpreterId: "someone-else", amountCents: 1 });
    assert.ok(result.success);
    assert.equal(insertedRow().interpreterId, ME);
    assert.equal(insertedRow().amountCents, 1850);
    assert.deepEqual([insertedRow().personalJobId, insertedRow().requestId], [null, null]);
    assert.deepEqual(audits().map((a) => a.action), ["expense_created"]);
    assert.match(audits()[0].details, /^expenseId=[0-9a-f-]+$/);
    assert.ok(!JSON.stringify(audits()).includes(SECRET) && !JSON.stringify(audits()).includes("18"), "no description or amount in the audit log");
  });
  it("refuses an invalid form and writes nothing", async () => {
    mine();
    const result = await save({ ...form, amount: "0", description: "" });
    assert.ok(!result.success && result.fieldErrors?.amount && result.fieldErrors?.description);
    assert.deepEqual(state.ops, []);
  });
  it("links a personal job only when it is the interpreter's own and within seven days", async () => {
    mine();
    state.rows[PERSONAL] = [];
    const foreign = await save({ ...form, link: `job:${JOB}` });
    assert.ok(!foreign.success && foreign.fieldErrors?.link === "Choose one of your own jobs.");
    const sent = state.wheres.find((w) => w.table === PERSONAL);
    assert.ok(sent);
    assert.deepEqual((await renderWhere(sent.condition)).params, [JOB, ME]);
    state.rows[PERSONAL] = [job("2025-04-10T18:00:00Z")];
    const far = await save({ ...form, link: `job:${JOB}` });
    assert.ok(!far.success && /more than 7 days/.test(far.error));
    assert.ok(!state.ops.includes(`insert:${TABLE}`));
    state.rows[PERSONAL] = [job("2025-04-28T18:00:00Z")];
    assert.ok((await save({ ...form, link: `job:${JOB}` })).success);
    assert.equal(insertedRow().personalJobId, JOB);
  });
  it("links an agency job only through the interpreter's own accepted offer, in the window", async () => {
    mine();
    state.rows.offers = [];
    const foreign = await save({ ...form, link: `request:${REQ}` });
    assert.ok(!foreign.success && foreign.fieldErrors?.link);
    const sent = state.wheres.find((w) => w.table === "offers");
    assert.ok(sent);
    assert.deepEqual((await renderWhere(sent.condition)).params, [ME, REQ, "accepted"]);
    state.rows.offers = [booking("2025-05-08T18:00:00.000Z")];
    assert.ok((await save({ ...form, link: `request:${REQ}` })).success);
    assert.deepEqual([insertedRow().requestId, insertedRow().personalJobId], [REQ, null]);
  });
  it("keeps an unchanged link on an unchanged date without checking it again, but checks a changed date", async () => {
    mine();
    state.rows[TABLE] = [row({ personalJobId: JOB })];
    state.returning[TABLE] = [row({ personalJobId: JOB, amountCents: 2000 })];
    state.rows[PERSONAL] = [job("2020-01-01T18:00:00Z")];
    assert.ok((await save({ ...form, id: ID, amount: "20", link: `job:${JOB}` })).success);
    assert.ok(!state.ops.includes(`select:${PERSONAL}`));
    const moved = await save({ ...form, id: ID, spentOn: "2025-05-02", link: `job:${JOB}` });
    assert.ok(!moved.success && /more than 7 days/.test(moved.error));
  });
  it("updates only a row that is the interpreter's own (id AND interpreter_id)", async () => {
    mine();
    state.rows[TABLE] = [row()];
    state.returning[TABLE] = [row()];
    assert.ok((await save({ ...form, id: ID })).success);
    for (const sent of state.wheres.filter((w) => w.table === TABLE)) assert.deepEqual((await renderWhere(sent.condition)).params, [ID, ME]);
    assert.deepEqual(audits().map((a) => a.action), ["expense_updated"]);
    reset();
    mine();
    state.rows[TABLE] = [];
    assert.equal((await save({ ...form, id: ID })).success, false);
    assert.equal((await save({ ...form, id: "not-a-uuid" })).success, false);
    assert.ok(!state.ops.includes(`update:${TABLE}`));
  });
  it("stops at 5,000, and says plainly when the table is missing or anything else fails", async () => {
    mine();
    state.counts[TABLE] = 5000;
    const full = await save(form);
    assert.ok(!full.success && /limit of 5,000/.test(full.error));
    state.counts[TABLE] = 1;
    state.writeErrors[TABLE] = pgError("42P01");
    const missing = await save(form);
    assert.ok(!missing.success && /not set up on this database yet/.test(missing.error));
    state.writeErrors[TABLE] = new Error("boom");
    const other = await save(form);
    assert.ok(!other.success && /could not save/.test(other.error) && !JSON.stringify(other).includes("boom"));
    assert.deepEqual(audits(), []);
  });
});

describe("deleteExpense", () => {
  it("deletes by id AND interpreter, audits the id, and an unknown or foreign id is not found", async () => {
    mine();
    state.returning[TABLE] = [{ id: ID }];
    assert.deepEqual(await remove(ID), { success: true });
    const sent = state.wheres.filter((w) => w.table === TABLE).at(-1);
    assert.ok(sent);
    assert.deepEqual((await renderWhere(sent.condition)).params, [ID, ME]);
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["expense_deleted", `expenseId=${ID}`]]);
    reset();
    mine();
    state.returning[TABLE] = [];
    assert.equal((await remove(ID)).success, false);
    assert.equal((await remove("nope")).success, false);
  });
});

describe("loadMyExpenses", () => {
  const seed = () => {
    state.rows[TABLE] = [row()];
    state.rows[PERSONAL] = [job("2025-12-31T23:00:00-08:00"), job("2099-01-01T18:00:00Z", { id: ID })];
    state.rows.offers = [booking("2025-06-01T18:00:00.000Z")];
  };
  it("returns the interpreter's expenses, related jobs, approved miles and completed personal miles in local dates", async () => {
    mine();
    seed();
    const data = await load();
    assert.equal(data.status, "ok");
    assert.equal(data.expenses?.length, 1);
    assert.deepEqual(data.jobs?.map((j) => [j.kind, j.date]), [["personal", "2025-12-31"], ["personal", "2099-01-01"], ["agency", "2025-06-01"]]);
    assert.deepEqual(data.miles?.agency.approved, [{ date: "2025-06-01", miles: 30.5 }]);
    assert.deepEqual(data.miles?.personal.items, [{ date: "2025-12-31", miles: 12 }], "the upcoming job is not counted");
    assert.match(data.today ?? "", /^\d{4}-\d{2}-\d{2}$/);
    for (const table of [TABLE, PERSONAL]) {
      const sent = state.wheres.find((w) => w.table === table);
      assert.ok(sent, table);
      assert.deepEqual((await renderWhere(sent.condition)).params, [ME]);
    }
  });
  it("without 0014 the tab still works and personal miles are not ready; a failed agency read is an error, not zero", async () => {
    mine();
    seed();
    state.errors[PERSONAL] = pgError("42P01");
    const noPersonal = await load();
    assert.equal(noPersonal.status, "ok");
    assert.deepEqual(noPersonal.miles?.personal, { status: "not_ready" });
    assert.equal(noPersonal.miles?.agency.status, "ok");
    reset();
    mine();
    seed();
    state.errors.timesheets = new Error("boom");
    const noAgency = await load();
    assert.deepEqual(noAgency.miles?.agency, { status: "error" });
    assert.equal(noAgency.miles?.personal.status, "ok");
  });
  it("without 0018 it says not_ready, and error otherwise, never throwing", async () => {
    mine();
    state.errors[TABLE] = pgError("42P01");
    assert.deepEqual(await load(), { status: "not_ready" });
    state.errors[TABLE] = new Error("boom");
    assert.deepEqual(await load(), { status: "error" });
  });
});

describe("GET /api/my-work/expenses/export", () => {
  const get = (query = "?year=2025") => GET(new Request(`http://localhost/api/my-work/expenses/export${query}`));
  const text = async (r: Response) => new TextDecoder().decode(new Uint8Array(await r.arrayBuffer()).slice(3));

  it("needs a sign-in (401) and an interpreter (403), and reads nothing otherwise", async () => {
    assert.equal((await get()).status, 401);
    state.session = agency();
    assert.equal((await get()).status, 403);
    assert.deepEqual(state.ops, []);
  });
  it("answers 400 for a missing or invalid year, report or category, before reading anything", async () => {
    mine();
    for (const query of ["", "?year=abc", "?year=1999", "?year=2025&report=x", "?year=2025&category=x"]) assert.equal((await get(query)).status, 400, query);
    assert.deepEqual(state.ops, []);
  });
  it("downloads the interpreter's own line items, never cached, with no job title, and the formula guard", async () => {
    mine();
    state.rows[TABLE] = [row({ requestId: REQ }), row({ id: "2", description: "=1+1", spentOn: "2025-02-02" }), row({ id: "3", spentOn: "2024-02-02" })];
    state.rows.offers = [booking("2025-05-02T18:00:00.000Z")];
    const sent = await get();
    assert.equal(sent.status, 200);
    assert.equal(sent.headers.get("cache-control"), "no-store, private");
    assert.equal(sent.headers.get("content-disposition"), 'attachment; filename="terpdesk-expenses-2025.csv"');
    const body = await text(sent);
    const lines = body.split("\r\n");
    assert.equal(lines.length, 3, "the 2024 row is not in the 2025 file");
    assert.ok(body.includes("'=1+1") && body.includes("Agency job,2025-05-02") && !body.includes("Secret Client"));
    const where = state.wheres.find((w) => w.table === TABLE);
    assert.ok(where);
    assert.deepEqual((await renderWhere(where.condition)).params, [ME]);
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["expenses_exported", "year=2025; report=lines; rows=2"]]);
    assert.ok(!JSON.stringify(audits()).includes(SECRET));
  });
  it("downloads the summary with category totals and miles", async () => {
    mine();
    state.rows[TABLE] = [row()];
    state.rows.offers = [booking("2025-05-02T18:00:00.000Z")];
    state.rows[PERSONAL] = [job("2025-05-03T18:00:00Z")];
    const sent = await get("?year=2025&report=summary");
    assert.equal(sent.headers.get("content-disposition"), 'attachment; filename="terpdesk-expense-summary-2025.csv"');
    const body = await text(sent);
    assert.ok(body.includes("2025,Expenses,Parking & Tolls,1,18.50,") && body.includes("Combined miles,,,42.5"));
  });
  it("answers 503 without 0018, 200 with unavailable miles without 0014, and 500 without leaking otherwise", async () => {
    mine();
    state.errors[TABLE] = pgError("42P01");
    assert.equal((await get()).status, 503);
    assert.equal((await get("?year=2025&report=summary")).status, 503);
    delete state.errors[TABLE];
    state.errors[PERSONAL] = pgError("42P01");
    const partial = await get("?year=2025&report=summary");
    assert.equal(partial.status, 200);
    assert.ok((await text(partial)).includes("Completed personal job miles,,,Unavailable"));
    state.errors[TABLE] = new Error("boom-secret");
    const failed = await get();
    assert.equal(failed.status, 500);
    assert.ok(!(await failed.text()).includes("boom-secret"));
  });
});
