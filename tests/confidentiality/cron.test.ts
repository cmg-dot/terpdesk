import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { install, reset, state } from "../availability/harness";
import { periodKeyFor } from "@/lib/confidentiality/rules";

/**
 * The daily confidentiality reminder: one email per interpreter, period and text, only to Due or Overdue interpreters with a login, through
 * sendEmail and the per-interpreter switch; a muted one costs no writes; a failed send releases the claim.
 */

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const V1 = "11111111-1111-4111-8111-111111111111";
const KEY = periodKeyFor(new Date());
const sends: { to: string; subject: string; text: string; html: string }[] = [];
let outcome: "sent" | "muted" | "suppressed" | "throw" = "sent";
let gate: "allowed" | "muted" = "allowed";

type Route = typeof import("@/app/api/cron/confidentiality-reminders/route");
let GET: Route["GET"];
const call = (auth = "Bearer test-cron-secret") => GET(new Request("http://localhost/api/cron/confidentiality-reminders", { headers: { authorization: auth } }));
const claims = () => state.inserted.filter((i) => i.table === "confidentiality_reminders");

before(async () => {
  process.env.CRON_SECRET = "test-cron-secret";
  process.env.NEXT_PUBLIC_APP_URL = "https://app.example";
  await install();
  mock.module("@/lib/emailGate", { namedExports: { checkRecipient: async () => gate } });
  mock.module("@/lib/timesheetEmail", {
    namedExports: {
      sendEmail: async (to: string, subject: string, html: string, text: string) => {
        sends.push({ to, subject, html, text });
        if (outcome === "throw") throw new Error("ses down");
        return outcome;
      },
    },
  });
  ({ GET } = await import("@/app/api/cron/confidentiality-reminders/route"));
});

beforeEach(() => {
  reset();
  sends.length = 0;
  outcome = "sent";
  gate = "allowed";
  delete process.env.EMAIL_SILENT_MODE;
  state.rows.confidentiality_form_versions = [{ id: V1, title: "Agreement", body: "The whole agreement text that must never be emailed.", textSha256: "a".repeat(64), effect: "next_cycle", effectivePeriod: "2020-H1", publishedAt: new Date("2020-01-02T00:00:00Z"), publishedByName: "Staff" }];
  state.rows.agency_interpreters = [{ interpreterId: ME, name: "Morgan Vale", email: "morgan@example.test", userId: "login-1", createdAt: new Date("2020-01-01T00:00:00Z") }];
  state.rows.confidentiality_form_signatures = [];
});

describe("the reminder email", () => {
  it("names the period and links to the page; never the agreement text; no em dash", async () => {
    const { buildConfidentialityReminderEmail } = await import("@/lib/confidentiality/email");
    const email = buildConfidentialityReminderEmail({ name: "Morgan", periodLabel: "January to June 2027", url: "https://app.example/confidentiality", overdue: false });
    assert.equal(email.subject, "Confidentiality agreement to sign - terpDESK");
    for (const body of [email.html, email.text]) {
      assert.ok(body.includes("January to June 2027") && body.includes("Review and sign") && body.includes("https://app.example/confidentiality"));
      assert.ok(!body.includes("—"));
    }
    const late = buildConfidentialityReminderEmail({ name: "", periodLabel: "January to June 2027", url: "https://app.example/confidentiality", overdue: true });
    assert.match(late.text, /overdue/i);
  });
});

describe("GET /api/cron/confidentiality-reminders", () => {
  it("needs the cron secret", async () => {
    assert.equal((await call("Bearer nope")).status, 401);
    assert.equal(sends.length, 0);
  });
  it("a Due interpreter with a login: one email, one claim, and the agreement text never sent", async () => {
    const body = await (await call()).json();
    assert.deepEqual(body, { success: true, due: 1, sent: 1, held: 0, failed: 0 });
    assert.equal(sends.length, 1);
    assert.equal(sends[0].to, "morgan@example.test");
    assert.ok(sends[0].text.includes("/confidentiality"));
    assert.ok(!sends[0].text.includes("must never be emailed") && !sends[0].html.includes("must never be emailed"));
    assert.deepEqual(claims().map((c) => c.values), [{ interpreterId: ME, periodKey: KEY, formVersionId: V1 }]);
  });
  it("already reminded for this period and text: nothing sent", async () => {
    state.returning.confidentiality_reminders = [];
    const body = await (await call()).json();
    assert.equal(body.sent, 0);
    assert.equal(sends.length, 0);
  });
  it("muted or silent: no claim written, nothing sent", async () => {
    gate = "muted";
    assert.equal((await (await call()).json()).held, 1);
    process.env.EMAIL_SILENT_MODE = "true";
    gate = "allowed";
    assert.equal((await (await call()).json()).held, 1);
    assert.equal(claims().length, 0);
    assert.equal(sends.length, 0);
  });
  it("a send that fails or is held releases the claim", async () => {
    outcome = "throw";
    const thrown = await (await call()).json();
    assert.equal(thrown.failed, 1, JSON.stringify(thrown));
    outcome = "suppressed";
    assert.equal((await (await call()).json()).held, 1);
    assert.equal(state.ops.filter((o) => o === "delete:confidentiality_reminders").length, 2);
  });
  it("signed, shadow profiles and nothing published: no email", async () => {
    state.rows.confidentiality_form_signatures = [{ interpreterId: ME, formVersionId: V1, periodKey: KEY, agreedAt: new Date() }];
    assert.equal((await (await call()).json()).due, 0);
    state.rows.confidentiality_form_signatures = [];
    state.rows.agency_interpreters = [{ interpreterId: ME, name: "Shadow", email: "s@example.test", userId: null, createdAt: new Date("2020-01-01T00:00:00Z") }];
    assert.equal((await (await call()).json()).due, 0);
    state.rows.confidentiality_form_versions = [];
    assert.equal((await (await call()).json()).due, 0);
    assert.equal(sends.length, 0);
  });
  it("runs daily from vercel.json", () => {
    const crons = (JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] }).crons;
    assert.ok(crons.some((c) => c.path === "/api/cron/confidentiality-reminders" && c.schedule === "0 17 * * *"));
  });
});
