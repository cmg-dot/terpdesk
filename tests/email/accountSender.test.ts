import { after, before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";

/**
 * Interpreter-facing account mail (sign-up, roster invite, password reset and change notice, profile claim, email change, two-step notices)
 * is sent from EMAIL_ACCOUNT_FROM_ADDRESS when it is set, display name included; the agency's own mail (offers, timesheet links) never is.
 * With it unset or blank, the sender is exactly what it was before. SES is replaced: no test can send a real email.
 */

const sent: { to: string; from: string }[] = [];
type Send = (to: string, subject: string, html: string, text: string, options?: { purpose?: "operational" | "account"; from?: string }) => Promise<string>;
let sendEmail: Send;
let accountMail: Record<string, () => Promise<unknown>>;

const env = process.env as Record<string, string | undefined>;
const NAMED = "terpDESK <hello@myterpdesk.com>";
const AGENCY = "dispatch@aslprofessionals.net";
const TO = "interp@example.org";
const link = "https://example.test/x?token=t";

before(async () => {
  class FakeSes {
    async send(command: { input: { Source: string; Destination: { ToAddresses: string[] } } }): Promise<unknown> {
      sent.push({ to: command.input.Destination.ToAddresses[0], from: command.input.Source });
      return {};
    }
  }
  class FakeCommand {
    constructor(readonly input: unknown) {}
  }
  mock.module("@aws-sdk/client-ses", { namedExports: { SESClient: FakeSes, SendEmailCommand: FakeCommand } });
  // The agency's own mail asks the roster (a database) whether the person may be emailed; here the answer is yes, so its sender can be seen.
  mock.module("@/lib/emailGate", { namedExports: { checkRecipient: async () => "allowed" } });
  sendEmail = (await import("@/lib/timesheetEmail")).sendEmail as unknown as Send;
  const account = await import("@/lib/accountEmail");
  const mfa = await import("@/lib/mfaEmail");
  const signup = await import("@/lib/signup/emails");
  const change = await import("@/lib/emailChangeEmails");
  // Sign-up and email-change mail print their links instead of sending outside production; the real send path is what is tested here.
  accountMail = {
    "password reset": () => account.sendPasswordResetEmail({ to: TO, name: "Sam", link }),
    "password changed": () => account.sendPasswordChangedEmail({ to: TO, name: "Sam", via: "reset", resetUrl: link }),
    "profile claim": () => account.sendProfileClaimEmail({ to: TO, name: "Sam", link }),
    "two-step notice": () => mfa.sendMfaChangedEmail(TO, "enabled"),
    "sign-up link": () => signup.signupMailer.link(TO, link, false),
    "already have an account": () => signup.signupMailer.haveAccount(TO),
    "profile elsewhere": () => signup.signupMailer.profileElsewhere(TO),
    "roster invite": () => signup.signupMailer.invite(TO, link, "An Agency"),
    "email change: approve": () => change.emailChangeMailer.approve(TO, link, "new@example.org", "An Agency"),
    "email change: confirm": () => change.emailChangeMailer.confirm(TO, link),
    "email change: changed": () => change.emailChangeMailer.changed(TO, "n***@example.org"),
  };
});

const was = { node: process.env.NODE_ENV };
beforeEach(() => {
  sent.length = 0;
  env.NODE_ENV = "production";
  env.EMAIL_SILENT_MODE = "true";
  delete env.NEXT_PUBLIC_DEMO_MODE;
  delete env.EMAIL_FROM_ADDRESS;
  delete env.EMAIL_ACCOUNT_FROM_ADDRESS;
});
after(() => {
  env.NODE_ENV = was.node;
});

describe("with EMAIL_ACCOUNT_FROM_ADDRESS set", () => {
  it("every account mail goes out from it, display name included", async () => {
    env.EMAIL_ACCOUNT_FROM_ADDRESS = NAMED;
    for (const [name, run] of Object.entries(accountMail)) {
      sent.length = 0;
      await run();
      assert.deepEqual(sent.map((s) => s.from), [NAMED], name);
    }
  });
  it("the value is trimmed", async () => {
    env.EMAIL_ACCOUNT_FROM_ADDRESS = `  ${NAMED}  `;
    await accountMail["password reset"]();
    assert.equal(sent[0].from, NAMED);
  });
  it("an explicit sender on the call still wins", async () => {
    env.EMAIL_ACCOUNT_FROM_ADDRESS = NAMED;
    await sendEmail(TO, "s", "<p>h</p>", "t", { purpose: "account", from: "other@example.org" });
    assert.equal(sent[0].from, "other@example.org");
  });
  it("the agency's own mail (offers, timesheet links) never uses it", async () => {
    env.EMAIL_ACCOUNT_FROM_ADDRESS = NAMED;
    env.EMAIL_SILENT_MODE = "false";
    assert.equal(await sendEmail("interp@example.org", "New job offer", "<p>h</p>", "t"), "sent");
    assert.deepEqual(sent.map((s) => s.from), [AGENCY]);
  });
});

describe("with it unset or blank, the sender is what it was", () => {
  it("is the agency dispatch address", async () => {
    for (const value of [undefined, "", "   "]) {
      sent.length = 0;
      if (value === undefined) delete env.EMAIL_ACCOUNT_FROM_ADDRESS;
      else env.EMAIL_ACCOUNT_FROM_ADDRESS = value;
      for (const [name, run] of Object.entries(accountMail)) {
        await run();
        assert.equal(sent.at(-1)?.from, AGENCY, `${name} (${JSON.stringify(value)})`);
      }
    }
  });
  it("is EMAIL_FROM_ADDRESS when that is set (the demo's own sender)", async () => {
    env.EMAIL_FROM_ADDRESS = "demo@example.org";
    await accountMail["password changed"]();
    assert.equal(sent[0].from, "demo@example.org");
  });
});

describe("the guards still hold", () => {
  it("a demo without its own sender sends nothing, even with an account sender set", async () => {
    env.NEXT_PUBLIC_DEMO_MODE = "true";
    env.EMAIL_ACCOUNT_FROM_ADDRESS = NAMED;
    assert.equal(await sendEmail(TO, "s", "<p>h</p>", "t", { purpose: "account" }), "suppressed");
    assert.deepEqual(sent, []);
  });
  it("Silent Mode still mutes the agency's own mail and not account mail", async () => {
    env.EMAIL_ACCOUNT_FROM_ADDRESS = NAMED;
    assert.equal(await sendEmail(TO, "New job offer", "<p>h</p>", "t"), "suppressed", "silent: the offer is muted although the recipient is allowed");
    assert.equal(await sendEmail(TO, "Reset", "<p>h</p>", "t", { purpose: "account" }), "sent");
    assert.deepEqual(sent.map((s) => s.from), [NAMED]);
  });
  it("EMAIL_SILENT_MODE is one global switch: nothing in the code reads a per-recipient exception for it", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/lib/timesheetEmail.ts", "utf8");
    assert.match(source, /EMAIL_SILENT_MODE === "true" && options\.purpose !== "account"/);
  });
});
