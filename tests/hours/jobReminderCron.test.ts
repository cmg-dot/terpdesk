import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { install, renderWhere, reset, state } from "../availability/harness";
import { uuid } from "../invoicing/fixtures";

const REQ = uuid(101);
const OFFER = uuid(102);
const INTERP = uuid(103);

/**
 * The hourly job reminder cron: claim the once-only key inside one UPDATE that also checks the booking is still live, re-check the row it
 * returns, send through sendEmail (so silent mode and the per-interpreter switch apply), and link to the job. The claim is released when the
 * email was muted or suppressed or something failed before the send, and kept when the send itself failed, so a reminder never goes out twice
 * (owner, 2026-12-14).
 */

const HOUR = 3_600_000;
const sends: { to: string; subject: string; text: string }[] = [];
let outcome: "sent" | "muted" | "suppressed" | "throw" = "sent";
let gate: "allowed" | "muted" | "not_allowlisted" = "allowed";
let buildThrows = false;
let start = 0;

before(async () => {
  process.env.CRON_SECRET = "test-cron-secret";
  process.env.NEXTAUTH_SECRET = "a-test-secret-that-is-long-enough-for-signing-0123456789";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.example";
  await install();
  mock.module("@/lib/emailGate", { namedExports: { checkRecipient: async () => gate } });
  mock.module("@/lib/timesheetEmail", {
    namedExports: {
      sendEmail: async (to: string, subject: string, _html: string, text: string) => {
        sends.push({ to, subject, text });
        if (outcome === "throw") throw new Error("ses down");
        return outcome;
      },
    },
  });
  const real = await import("@/lib/jobReminderEmail");
  mock.module("@/lib/jobReminderEmail", {
    namedExports: {
      ...real,
      buildJobReminderEmail: (...args: Parameters<typeof real.buildJobReminderEmail>) => {
        if (buildThrows) throw new Error("build failed");
        return real.buildJobReminderEmail(...args);
      },
    },
  });
});

const jobData = (over: Record<string, unknown> = {}) => ({
  startsAt: new Date(start).toISOString(), endsAt: new Date(start + HOUR).toISOString(),
  details: { format: "In person", setting: "Medical", timeZone: "America/Los_Angeles" }, ...over,
});
const claimedRow = (over: { status?: string; data?: unknown } = {}) => [{ title: "Follow-up", status: over.status ?? "booked", createdAt: new Date(start - 80 * HOUR), data: over.data ?? jobData() }];

// The fake answers every offers read with these rows: the loader's booking, and (status "accepted") the re-check after the claim.
const booking = () => ({ offerId: OFFER, requestId: REQ, interpreterId: INTERP, status: "accepted", bookedAt: new Date(start - 72 * HOUR), requestCreatedAt: new Date(start - 80 * HOUR), data: jobData() });

beforeEach(() => {
  reset();
  sends.length = 0;
  outcome = "sent";
  gate = "allowed";
  buildThrows = false;
  delete process.env.EMAIL_SILENT_MODE;
  start = Date.now() + 23 * HOUR;
  state.rows.offers = [booking()];
  state.returning.requests = claimedRow();
  state.rows.interpreters = [{ email: "terp@example.test", userId: "login-1" }];
});

const run = async (auth = "Bearer test-cron-secret") => {
  const { GET } = await import("@/app/api/cron/job-reminders/route");
  const res = await GET(new Request("https://app.example/api/cron/job-reminders", { headers: auth ? { authorization: auth } : {} }));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const writes = () => state.updated.filter((u) => u.table === "requests");
const setSql = async (i: number) => (await renderWhere((writes()[i].set as { data: unknown }).data)).sql;
const claims = async () => (await Promise.all(writes().map((_, i) => setSql(i)))).filter((s) => s.includes("jsonb_build_object")).length;
const releases = async () => (await Promise.all(writes().map((_, i) => setSql(i)))).filter((s) => !s.includes("jsonb_build_object")).length;
const counts = (body: Record<string, unknown>) => [body.due, body.sent, body.held, body.skipped, body.failed];

describe("job reminder cron", () => {
  it("unauthorized is 401", async () => {
    assert.equal((await run("Bearer wrong")).status, 401);
    assert.equal((await run("")).status, 401);
    assert.equal(sends.length, 0);
  });
  it("sends once and keeps the claim", async () => {
    const { status, body } = await run();
    assert.equal(status, 200);
    assert.deepEqual(counts(body), [1, 1, 0, 0, 0]);
    assert.equal(sends.length, 1);
    assert.equal(sends[0].to, "terp@example.test");
    assert.ok(sends[0].subject.startsWith("Job reminder · "), sends[0].subject);
    assert.deepEqual([await claims(), await releases()], [1, 0]);
  });
  it("the claim checks the booking inside the same UPDATE: not cancelled, the offer still accepted, the marker not already this start", async () => {
    await run();
    const where = state.wheres.filter((w) => w.table === "requests").at(-1);
    const { sql, params } = await renderWhere(where?.condition);
    assert.match(sql, /"canceled_at" is null/i, sql);
    assert.match(sql, /exists \(select 1 from "offers"/i, sql);
    assert.match(sql, /"offers"\."status" = 'accepted'/i, sql);
    assert.match(sql, /->> ?\$\d+::text\) is distinct from \$\d+::text/i, sql);
    assert.ok(params.includes(OFFER) && params.includes(INTERP) && params.includes(REQ), String(params));
  });
  it("a lost claim (another run, or the booking ended) does not send", async () => {
    state.returning.requests = [];
    const { body } = await run();
    assert.deepEqual([body.sent, body.skipped], [0, 1]);
    assert.equal(sends.length, 0);
    assert.equal(await releases(), 0);
  });
  for (const [name, row] of [
    ["cancelled", () => claimedRow({ status: "Cancelled" })],
    ["voided", () => claimedRow({ data: jobData({ void: { reason: "client_cancelled" } }) })],
    ["moved to another time", () => claimedRow({ data: jobData({ startsAt: new Date(start - 7 * HOUR).toISOString() }) })],
  ] as const) {
    it(`a booking ${name} since the list was loaded: released, skipped, not sent`, async () => {
      state.returning.requests = row();
      const { body } = await run();
      assert.deepEqual([body.sent, body.skipped], [0, 1]);
      assert.equal(sends.length, 0);
      assert.equal(await releases(), 1);
    });
  }
  it("a muted or suppressed result releases the claim", async () => {
    for (const result of ["muted", "suppressed"] as const) {
      reset();
      state.rows.offers = [booking()];
      state.returning.requests = claimedRow();
      state.rows.interpreters = [{ email: "terp@example.test", userId: "login-1" }];
      outcome = result;
      const { body } = await run();
      assert.deepEqual([body.sent, body.held], [0, 1], result);
      assert.equal(await releases(), 1, result);
    }
  });
  it("a send that throws keeps the claim (never twice) and counts failed", async () => {
    outcome = "throw";
    const { status, body } = await run();
    assert.equal(status, 200);
    assert.deepEqual([body.sent, body.failed], [0, 1]);
    assert.equal(await releases(), 0);
  });
  it("after a send throws, the run stops, so an SES outage burns at most one reminder per run (review fix)", async () => {
    outcome = "throw";
    const second = { ...booking(), offerId: uuid(104), requestId: uuid(105), interpreterId: uuid(106) };
    state.rows.offers = [booking(), second];
    const { body } = await run();
    assert.equal(sends.length, 1, "the second booking is never tried");
    assert.deepEqual([body.due, body.sent, body.failed], [2, 0, 1]);
  });
  it("an error before the send releases the claim, so the next run retries", async () => {
    buildThrows = true;
    const { body } = await run();
    assert.deepEqual([body.sent, body.failed], [0, 1]);
    assert.equal(sends.length, 0);
    assert.equal(await releases(), 1);
  });
  it("a muted interpreter is skipped before any claim, so muted bookings cost no writes", async () => {
    gate = "muted";
    const { body } = await run();
    assert.deepEqual([body.sent, body.held], [0, 1]);
    assert.equal(writes().length, 0);
    assert.equal(sends.length, 0);
  });
  it("silent mode claims nothing and sends nothing", async () => {
    process.env.EMAIL_SILENT_MODE = "true";
    const { status, body } = await run();
    assert.equal(status, 200);
    assert.deepEqual([body.sent, body.held], [0, 1]);
    assert.equal(writes().length, 0);
    assert.equal(sends.length, 0);
  });
  it("link: the job in terpDESK with a login, else the private details page", async () => {
    await run();
    assert.ok(sends[0].text.includes(`Open this job in terpDESK: https://app.example/jobs/${OFFER}`), sends[0].text);
    sends.length = 0;
    state.rows.interpreters = [{ email: "terp@example.test", userId: null }];
    await run();
    assert.ok(sends[0].text.includes("https://app.example/job-details?token="), sends[0].text);
  });
});

describe("the schedule", () => {
  it("vercel.json runs the job reminder every hour and keeps the other crons", () => {
    const crons = (JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] }).crons;
    assert.deepEqual(crons.find((c) => c.path === "/api/cron/job-reminders"), { path: "/api/cron/job-reminders", schedule: "0 * * * *" });
    for (const [path, schedule] of [["/api/cron/odhh-reminders", "0 2 * * *"], ["/api/cron/dispatch-timesheets", "0 15 * * *"], ["/api/cron/hours-overdue", "0 16 * * *"]]) {
      assert.deepEqual(crons.find((c) => c.path === path), { path, schedule }, path);
    }
  });
});
