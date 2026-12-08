import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SESClient } from "@aws-sdk/client-ses";
import { install, renderWhere, reset, state } from "../availability/harness";
import type { SignupMailer } from "@/lib/signup/emails";
import type { SignupCounts } from "@/lib/signup/throttle";

/** Asking to sign up: one answer for every address, at most one email, limits, and nothing created before the link is used. */

type Result = { success: boolean; error?: string; fieldErrors?: Record<string, string> };
let handle: (input: unknown, deps: { ipHash: string; now: Date; mailer: SignupMailer }) => Promise<Result>;
let throttle: typeof import("@/lib/signup/throttle");
let emails: typeof import("@/lib/signup/emails");
let sendEmail: typeof import("@/lib/timesheetEmail").sendEmail;

before(async () => {
  await install();
  handle = (await import("@/lib/signup/request")).handleSignupRequest;
  throttle = await import("@/lib/signup/throttle");
  emails = await import("@/lib/signup/emails");
  sendEmail = (await import("@/lib/timesheetEmail")).sendEmail;
});

const env = process.env as Record<string, string | undefined>;
beforeEach(() => {
  reset();
  env.EMAIL_SILENT_MODE = "false";
  delete env.NEXT_PUBLIC_DEMO_MODE;
});

const ROWS = "interpreter_signups";
const NOW = new Date("2026-12-01T12:00:00Z");
const NAME = "Zebulon Quarrington";
const form = { name: NAME, email: "New.Person@Example.com", phone: "206-555-0100" };
const clean: SignupCounts = { emailRecent: 0, emailHour: 0, ipHour: 0, ipDay: 0, allDay: 0 };
type Call = [string, ...unknown[]];
const mailer = (calls: Call[], fail = false): SignupMailer => {
  const record = (kind: string) => async (...args: unknown[]) => {
    calls.push([kind, ...args]);
    if (fail) throw new Error("ses down");
  };
  return { link: record("link"), haveAccount: record("haveAccount"), profileElsewhere: record("profileElsewhere"), invite: record("invite") };
};
const run = async (input: unknown = form, fail = false) => {
  const calls: Call[] = [];
  const result = await handle(input, { ipHash: "i".repeat(64), now: NOW, mailer: mailer(calls, fail) });
  return { result, calls };
};
const written = () => state.inserted.filter((i) => i.table === ROWS).map((i) => i.values as Record<string, unknown>);
const pgError = (code: string): Error => Object.assign(new Error("pg"), { code });

describe("one answer for every address", () => {
  const situations: { name: string; rows: Record<string, unknown[]>; email?: string; mail: string | null; link: boolean }[] = [
    { name: "unknown address", rows: {}, mail: "link", link: true },
    { name: "unclaimed agency profile", rows: { interpreters: [{ userId: null }] }, mail: "link", link: true },
    { name: "a login exists", rows: { users: [{ id: "u1" }] }, mail: "haveAccount", link: false },
    { name: "profile on another login", rows: { interpreters: [{ userId: "u9" }] }, mail: "profileElsewhere", link: false },
    { name: "placeholder address", rows: {}, email: "no-email-abc@no-email.invalid", mail: null, link: false },
  ];
  for (const situation of situations) {
    it(`${situation.name}: the same success, ${situation.mail ?? "no"} email`, async () => {
      Object.assign(state.rows, situation.rows);
      const { result, calls } = await run({ ...form, email: situation.email ?? form.email });
      assert.deepEqual(result, { success: true });
      assert.deepEqual(calls.map((c) => c[0]), situation.mail ? [situation.mail] : []);
      assert.equal(written().length, 1, "every accepted request is one row, for the limits");
      assert.equal(Boolean(written()[0].tokenHash), situation.link);
      assert.equal(Boolean(written()[0].expiresAt), situation.link);
      assert.ok(!state.ops.includes("insert:users") && !state.ops.includes("insert:interpreters") && !state.ops.some((op) => op.startsWith("update:")));
      assert.deepEqual(state.ops.filter((op) => op === "select:users" || op === "select:interpreters"), ["select:users", "select:interpreters"], "the same reads in every case");
    });
  }
  it("stores only the hash of the emailed link, valid 24 hours, for the lower-cased address", async () => {
    const { calls } = await run();
    const [, to, link, claims] = calls[0] as [string, string, string, boolean];
    assert.equal(to, "new.person@example.com");
    assert.equal(claims, false);
    const token = /^http:\/\/localhost:3000\/signup\/interpreter\/confirm\?token=([a-f0-9]{64})$/.exec(link)?.[1];
    assert.ok(token, link);
    const row = written()[0];
    assert.equal(row.tokenHash, createHash("sha256").update(token as string).digest("hex"));
    assert.equal((row.expiresAt as Date).getTime() - NOW.getTime(), 86_400_000);
    assert.equal(row.email, "new.person@example.com");
    assert.ok(!JSON.stringify(state.inserted).includes(token as string));
  });
  it("says the profile exists only in the email, and never gives the mailer a name", async () => {
    state.rows.interpreters = [{ userId: null }];
    const { calls } = await run();
    assert.equal(calls[0][3], true);
    assert.ok(!JSON.stringify(calls).includes("Zebulon"));
  });
  it("matches the address without regard to case", async () => {
    await run();
    for (const table of ["users", "interpreters"]) {
      const sent = state.wheres.find((w) => w.table === table);
      assert.ok(sent, table);
      const { sql, params } = await renderWhere(sent.condition);
      assert.match(sql, /lower\(/);
      assert.deepEqual(params, ["new.person@example.com"]);
    }
  });
});

describe("limits", () => {
  it("decides at each boundary, address-independent limits first", () => {
    const decide = (over: Partial<SignupCounts>) => throttle.decideThrottle({ ...clean, ...over }, 200);
    assert.equal(decide({}), "ok");
    assert.equal(decide({ emailRecent: 1 }), "email");
    assert.equal(decide({ emailHour: 4 }), "ok");
    assert.equal(decide({ emailHour: 5 }), "email");
    assert.equal(decide({ ipHour: 9 }), "ok");
    assert.equal(decide({ ipHour: 10 }), "ip");
    assert.equal(decide({ ipDay: 29 }), "ok");
    assert.equal(decide({ ipDay: 30 }), "ip");
    assert.equal(decide({ allDay: 199 }), "ok");
    assert.equal(decide({ allDay: 200 }), "busy");
    assert.equal(decide({ ipHour: 10, emailRecent: 1 }), "ip");
  });
  it("an address over its limit gets the normal answer, and nothing is written or sent", async () => {
    state.rows[ROWS] = [{ ...clean, emailRecent: 1 }];
    const { result, calls } = await run();
    assert.deepEqual(result, { success: true });
    assert.deepEqual(calls, []);
    assert.ok(!state.ops.includes(`insert:${ROWS}`) && !state.ops.includes("select:users"));
  });
  it("says so for the IP and for the daily cap", async () => {
    state.rows[ROWS] = [{ ...clean, ipHour: 10 }];
    assert.deepEqual((await run()).result, { success: false, error: "Too many requests. Try again later." });
    state.rows[ROWS] = [{ ...clean, allDay: 200 }];
    assert.deepEqual((await run()).result, { success: false, error: "Sign-up is busy. Try again tomorrow." });
  });
  it("takes the daily cap from SIGNUP_DAILY_CAP when it is a positive number", () => {
    env.SIGNUP_DAILY_CAP = "3";
    assert.equal(throttle.dailyCap(), 3);
    env.SIGNUP_DAILY_CAP = "nonsense";
    assert.equal(throttle.dailyCap(), 200);
    delete env.SIGNUP_DAILY_CAP;
    assert.equal(throttle.dailyCap(), 200);
  });
  it("deletes old rows before writing a new one", async () => {
    await run();
    assert.ok(state.ops.indexOf(`delete:${ROWS}`) < state.ops.indexOf(`insert:${ROWS}`));
  });
  it("reads the client address from the proxy headers and keeps only an HMAC of it", () => {
    assert.equal(throttle.clientIp(new Headers({ "x-real-ip": " 203.0.113.7 ", "x-forwarded-for": "198.51.100.1" })), "203.0.113.7");
    assert.equal(throttle.clientIp(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" })), "198.51.100.1");
    assert.equal(throttle.clientIp(new Headers()), "unknown");
    const hashed = throttle.hashIp("203.0.113.7");
    assert.match(hashed, /^[a-f0-9]{64}$/);
    assert.notEqual(hashed, createHash("sha256").update("203.0.113.7").digest("hex"), "keyed, not a plain hash");
    assert.equal(throttle.hashIp("203.0.113.7"), hashed);
  });
});

describe("when something is wrong", () => {
  it("reports every bad field and touches nothing", async () => {
    const { result } = await run({ name: "", email: "x", phone: "" });
    assert.ok(!result.success && result.fieldErrors?.name && result.fieldErrors.email && result.fieldErrors.phone);
    assert.deepEqual(state.ops, []);
  });
  it("a filled honeypot looks like success and does nothing", async () => {
    const { result, calls } = await run({ ...form, website: "http://spam" });
    assert.deepEqual(result, { success: true });
    assert.deepEqual([calls, state.ops], [[], []]);
  });
  it("refuses when this server cannot send, whatever the address (Silent Mode does not stop account mail)", async () => {
    env.EMAIL_SILENT_MODE = "true";
    assert.deepEqual((await run()).result, { success: true }, "Silent Mode mutes the system's own mail, not mail the person asked for");
    reset();
    env.NEXT_PUBLIC_DEMO_MODE = "true";
    delete env.EMAIL_FROM_ADDRESS;
    assert.equal((await run()).result.success, false);
    assert.deepEqual(state.ops, []);
  });
  it("says not available yet without 0019", async () => {
    state.errors[ROWS] = pgError("42P01");
    assert.deepEqual((await run()).result, { success: false, error: "Sign-up is not available yet. Please check back soon." });
  });
  it("a failed send still answers success", async () => {
    assert.deepEqual((await run(form, true)).result, { success: true });
  });
});

describe("the emails", () => {
  it("carry the link, no name, and no em-dash", () => {
    const link = "https://app.example.invalid/signup/interpreter/confirm?token=abc";
    const all = [emails.buildSignupEmail({ kind: "link", link, claimsProfile: false }), emails.buildSignupEmail({ kind: "link", link, claimsProfile: true }), emails.buildSignupEmail({ kind: "haveAccount" }), emails.buildSignupEmail({ kind: "profileElsewhere" })];
    assert.deepEqual(all.map((e) => e.subject), ["Confirm your email to create your terpDESK account", "Confirm your email to create your terpDESK account", "You already have a terpDESK account", "About your terpDESK sign-up"]);
    assert.ok(all[0].text.includes(link) && all[0].html.includes("token=abc"));
    assert.ok(!all[0].text.includes("already has an interpreter profile") && all[1].text.includes("already has an interpreter profile"));
    assert.ok(all[2].text.includes("/reset-password") && all[2].text.includes("/login"));
    for (const mail of all) assert.ok(!(mail.html + mail.text).includes("—") && !/Hello [A-Z]/.test(mail.text));
  });
  it("go out as account mail from the sign-up sender when one is set", async () => {
    const sources: string[] = [];
    const sent = mock.method(SESClient.prototype, "send", async (command: { input: { Source: string } }) => { sources.push(command.input.Source); });
    try {
      assert.equal(await sendEmail("a@example.invalid", "s", "h", "t", { purpose: "account", from: "hello@example.invalid" }), "sent");
      await sendEmail("a@example.invalid", "s", "h", "t", { purpose: "account" });
    } finally {
      sent.mock.restore();
    }
    assert.equal(sources[0], "hello@example.invalid");
    assert.equal(sources[1], process.env.EMAIL_FROM_ADDRESS?.trim() || "dispatch@aslprofessionals.net");
    assert.ok(!state.ops.some((op) => op.startsWith("select:")), "account mail skips the roster gate");
    const source = readFileSync(join(process.cwd(), "src", "lib", "signup", "emails.ts"), "utf8");
    assert.match(source, /purpose: "account", from: process\.env\.EMAIL_ACCOUNT_FROM_ADDRESS\?\.trim\(\) \|\| undefined/);
  });
  it("the action answers no sooner than the floor", () => {
    const action = readFileSync(join(process.cwd(), "src", "app", "actions", "signup.ts"), "utf8");
    assert.match(action, /MIN_RESPONSE_MS = 800/);
    assert.match(action, /MIN_RESPONSE_MS - \(Date\.now\(\) - started\)/);
  });
});
