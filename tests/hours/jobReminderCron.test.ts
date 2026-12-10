import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { install, reset, state } from "../availability/harness";
import { uuid } from "../invoicing/fixtures";

const REQ = uuid(101);
const OFFER = uuid(102);
const INTERP = uuid(103);

/**
 * The hourly job reminder cron: claim the once-only key, send through sendEmail (so silent mode and the per-interpreter switch apply),
 * keep the claim only when the email actually went out, and link to the job.
 */

const HOUR = 3_600_000;
const sends: { to: string; subject: string; text: string }[] = [];
const executed: string[] = [];
let outcome: "sent" | "muted" | "suppressed" | "throw" = "sent";
let claimAnswer: unknown[] = [{ id: REQ }];
let gate: "allowed" | "muted" | "not_allowlisted" = "allowed";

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
  const { db } = await import("@/db");
  const { PgDialect } = await import("drizzle-orm/pg-core");
  const dialect = new PgDialect();
  (db as unknown as { execute: (q: unknown) => Promise<unknown[]> }).execute = async (q: unknown) => {
    const { sql } = dialect.sqlToQuery(q as Parameters<typeof dialect.sqlToQuery>[0]);
    executed.push(sql);
    return /RETURNING/i.test(sql) ? claimAnswer : [];
  };
});

beforeEach(() => {
  reset();
  sends.length = 0;
  executed.length = 0;
  outcome = "sent";
  claimAnswer = [{ id: REQ }];
  gate = "allowed";
  delete process.env.EMAIL_SILENT_MODE;
  const start = Date.now() + 23 * HOUR;
  const data = { startsAt: new Date(start).toISOString(), endsAt: new Date(start + HOUR).toISOString(), details: { format: "In person", setting: "Medical", timeZone: "America/Los_Angeles" } };
  state.rows.offers = [{ offerId: OFFER, requestId: REQ, interpreterId: INTERP, status: "booked", offerCreatedAt: new Date(start - 72 * HOUR), requestCreatedAt: new Date(start - 80 * HOUR), data }];
  state.rows.requests = [{ id: REQ, title: "Follow-up", createdAt: new Date(start - 80 * HOUR), data }];
  state.rows.interpreters = [{ email: "terp@example.test", userId: "login-1" }];
});

const run = async (auth = "Bearer test-cron-secret") => {
  const { GET } = await import("@/app/api/cron/job-reminders/route");
  const res = await GET(new Request("https://app.example/api/cron/job-reminders", { headers: auth ? { authorization: auth } : {} }));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const releases = () => executed.filter((s) => !/RETURNING/i.test(s) && s.includes("jobReminderSent"));

describe("job reminder cron", () => {
  it("unauthorized is 401", async () => {
    assert.equal((await run("Bearer wrong")).status, 401);
    assert.equal((await run("")).status, 401);
    assert.equal(sends.length, 0);
  });
  it("sends once", async () => {
    const { status, body } = await run();
    assert.equal(status, 200);
    assert.deepEqual([body.due, body.sent, body.held, body.skipped, body.failed], [1, 1, 0, 0, 0]);
    assert.equal(sends.length, 1);
    assert.equal(sends[0].to, "terp@example.test");
    assert.ok(sends[0].subject.startsWith("Job reminder · "), sends[0].subject);
    const claim = executed.find((s) => /RETURNING/i.test(s)) ?? "";
    assert.ok(claim.includes("jobReminderSent") && /IS DISTINCT FROM/i.test(claim), claim);
    assert.equal(releases().length, 0, "the claim stays");
  });
  it("a muted interpreter releases the claim", async () => {
    outcome = "muted";
    const { body } = await run();
    assert.deepEqual([body.sent, body.held], [0, 1]);
    assert.equal(releases().length, 1);
  });
  it("a muted interpreter is skipped before any claim, so muted bookings cost no writes", async () => {
    gate = "muted";
    const { body } = await run();
    assert.deepEqual([body.sent, body.held], [0, 1]);
    assert.equal(executed.length, 0, executed.join(" | "));
    assert.equal(sends.length, 0);
  });
  it("silent mode claims nothing and sends nothing", async () => {
    process.env.EMAIL_SILENT_MODE = "true";
    const { status, body } = await run();
    assert.equal(status, 200);
    assert.deepEqual([body.sent, body.held], [0, 1]);
    assert.equal(executed.length, 0);
    assert.equal(sends.length, 0);
  });
  it("the marker records the start it reminded for", async () => {
    await run();
    const claim = executed.find((s) => /RETURNING/i.test(s)) ?? "";
    assert.ok(/->>/.test(claim) && /IS DISTINCT FROM/i.test(claim), claim);
  });
  it("a lost claim does not send", async () => {
    claimAnswer = [];
    const { body } = await run();
    assert.deepEqual([body.sent, body.skipped], [0, 1]);
    assert.equal(sends.length, 0);
  });
  it("a throw releases and counts failed", async () => {
    outcome = "throw";
    const { status, body } = await run();
    assert.equal(status, 200);
    assert.deepEqual([body.sent, body.failed], [0, 1]);
    assert.equal(releases().length, 1);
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
