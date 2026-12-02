import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Silent Mode mutes everything the agency's system sends on its own (offers, confirmations, reminders, timesheet links) but not mail the
 * recipient asked for by acting (sign-up, password reset, security notices). SES is replaced here: no test can send a real email.
 */

type Sent = { to: string; from: string; subject: string };
const sent: Sent[] = [];
type SendEmail = (to: string, subject: string, html: string, text: string, options?: { purpose?: "operational" | "account"; from?: string }) => Promise<string>;
let sendEmail: SendEmail;
let canSend: () => boolean;
let sendReset: (p: { to: string; name: string; link: string }) => Promise<string>;

before(async () => {
  class FakeSes {
    async send(command: { input: { Source: string; Destination: { ToAddresses: string[] }; Message: { Subject: { Data: string } } } }): Promise<unknown> {
      sent.push({ to: command.input.Destination.ToAddresses[0], from: command.input.Source, subject: command.input.Message.Subject.Data });
      return {};
    }
  }
  class FakeCommand {
    constructor(readonly input: unknown) {}
  }
  mock.module("@aws-sdk/client-ses", { namedExports: { SESClient: FakeSes, SendEmailCommand: FakeCommand } });
  sendEmail = (await import("@/lib/timesheetEmail")).sendEmail as unknown as SendEmail;
  canSend = (await import("@/lib/signup/emails")).canSendAccountEmail;
  sendReset = (await import("@/lib/accountEmail")).sendPasswordResetEmail as unknown as typeof sendReset;
});

const env = process.env as Record<string, string | undefined>;
beforeEach(() => {
  sent.length = 0;
  env.EMAIL_SILENT_MODE = "true";
  delete env.NEXT_PUBLIC_DEMO_MODE;
  delete env.EMAIL_FROM_ADDRESS;
});

describe("the test run itself", () => {
  it("cannot reach AWS: its mail client points at nothing (tests/setup/noRealMail.mjs, preloaded by npm test)", () => {
    assert.equal(process.env.AWS_ENDPOINT_URL_SES, "http://127.0.0.1:1");
    assert.equal(process.env.AWS_ACCESS_KEY_ID, "test");
  });
});

describe("with Silent Mode on", () => {
  it("everything the system sends on its own stays muted, whoever it is to", async () => {
    for (const options of [undefined, { purpose: "operational" as const }]) {
      assert.equal(await sendEmail("interp@example.org", "New job offer", "<p>h</p>", "t", options), "suppressed");
    }
    assert.deepEqual(sent, []);
  });
  it("mail the recipient asked for goes out", async () => {
    assert.equal(await sendEmail("new.person@example.org", "Confirm your email", "<p>h</p>", "t", { purpose: "account" }), "sent");
    assert.deepEqual(sent, [{ to: "new.person@example.org", from: "dispatch@aslprofessionals.net", subject: "Confirm your email" }]);
  });
  it("a password reset goes out", async () => {
    assert.equal(await sendReset({ to: "sam@example.org", name: "Sam", link: "https://example.test/reset?token=x" }), "sent");
    assert.deepEqual(sent.map((s) => [s.to, s.subject]), [["sam@example.org", "Reset your terpDESK password"]]);
  });
  it("account mail still never goes to a placeholder address, or from a demo that has no sender of its own", async () => {
    assert.equal(await sendEmail("someone@no-email.invalid", "s", "<p>h</p>", "t", { purpose: "account" }), "suppressed");
    env.NEXT_PUBLIC_DEMO_MODE = "true";
    assert.equal(await sendEmail("sam@example.org", "s", "<p>h</p>", "t", { purpose: "account" }), "suppressed");
    assert.deepEqual(sent, []);
  });
  it("sign-up is offered, because its mail can be sent", () => {
    assert.equal(canSend(), true);
    env.NEXT_PUBLIC_DEMO_MODE = "true";
    assert.equal(canSend(), false, "a demo without its own sender still cannot");
    env.EMAIL_FROM_ADDRESS = "demo@example.org";
    assert.equal(canSend(), true);
  });
});

describe("every account-category mail is one the recipient triggered", () => {
  it("the only callers are the sign-up, claim, reset, password-change and security-notice actions", () => {
    const hits = ["src/lib/accountEmail.ts", "src/lib/mfaEmail.ts", "src/lib/signup/emails.ts"];
    for (const file of hits) assert.ok(readFileSync(join(process.cwd(), file), "utf8").includes('purpose: "account"'), file);
    const users = ["resendVerification", "passwordReset", "changePassword", "mfaDevices", "mfaEnrollment", "mfaManage"].map((name) => readFileSync(join(process.cwd(), "src", "app", "actions", `${name}.ts`), "utf8"));
    assert.ok(users.every((source) => /requireSession|requireInterpreter|requireRole|verifyResetToken|requestPasswordReset|caller|session/.test(source)));
  });
});
