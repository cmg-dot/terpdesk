import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";
import { placeholderEmailFor } from "@/lib/placeholderEmail";

/**
 * "Email me a password reset link" from a roster interpreter who has no login yet (a shadow profile: Elizabeth and Paula, 2026-12-22).
 * Nothing used to be sent. Now the agency's own invitation goes instead, so they can set a password. The form's answer is the same
 * success in every case, so it never reveals who has an account. Made-up people.
 */

type Reset = typeof import("@/app/actions/passwordReset").requestPasswordReset;
let requestPasswordReset: Reset;
let mailer: typeof import("@/lib/signup/emails").signupMailer;
const invites: { to: string; link: string }[] = [];

before(async () => {
  await install();
  ({ requestPasswordReset } = await import("@/app/actions/passwordReset"));
  ({ signupMailer: mailer } = await import("@/lib/signup/emails"));
  // The invitation goes through the shared mailer object; record it instead of sending.
  mailer.invite = async (to, link) => { invites.push({ to, link }); };
  mailer.haveAccount = async () => { throw new Error("haveAccount must not be sent here"); };
});
beforeEach(() => {
  reset();
  invites.length = 0;
  state.rows.audit_logs = [{ sent: 0, last: null }];
  state.counts.audit_logs = 0;
});

const SHADOW = { id: "5c1d7f0e-8a2b-4c3d-9e4f-1a2b3c4d5e6f", name: "Sam Rivera", email: "sam@example.com", phone: null, userId: null };
const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; details: string; userId: string | null; userEmail: string | null });

describe("requestPasswordReset for someone with no login", () => {
  it("a shadow profile on the roster gets the agency's invitation, and the answer is the usual success", async () => {
    state.rows.users = [];
    state.rows.interpreters = [SHADOW];
    const result = await requestPasswordReset({ email: "Sam@Example.com" });
    assert.deepEqual(result, { success: true });
    assert.equal(invites.length, 1);
    assert.equal(invites[0].to, "sam@example.com");
    assert.match(invites[0].link, /\/signup\/interpreter\/confirm\?token=[0-9a-f]{64}$/);
    assert.equal(state.inserted.filter((i) => i.table === "interpreter_signups").length, 1);
    const [invite, resetRow] = audits();
    assert.deepEqual([invite.action, invite.details, invite.userId], ["roster_invite_sent", `interpreterId=${SHADOW.id}`, null]);
    assert.deepEqual([resetRow.action, resetRow.details], ["password_reset_requested", "no account; invite=sent"]);
    assert.equal(state.inserted.some((i) => i.table === "verification_tokens"), false, "no reset link for an address without a login");
  });

  it("an unknown address: nothing is sent, same answer", async () => {
    state.rows.users = [];
    state.rows.interpreters = [];
    assert.deepEqual(await requestPasswordReset({ email: "nobody@example.com" }), { success: true });
    assert.equal(invites.length, 0);
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["password_reset_requested", "no account"]]);
  });

  it("a placeholder address (.invalid) is never invited and never read for a profile", async () => {
    state.rows.users = [];
    // The bulk import's stand-in for someone with no address (lib/placeholderEmail.ts).
    const placeholder = placeholderEmailFor("0123456789abcdef0123");
    state.rows.interpreters = [{ ...SHADOW, email: placeholder }];
    assert.deepEqual(await requestPasswordReset({ email: placeholder }), { success: true });
    assert.equal(invites.length, 0);
    assert.equal(state.selects.some((s) => s.table === "interpreters"), false);
    assert.deepEqual(audits().map((a) => a.details), ["no account"]);
  });

  it("a profile that already has a login gets the normal reset link, not an invitation", async () => {
    state.rows.users = [{ id: "u-1", name: "Sam Rivera" }];
    state.rows.interpreters = [SHADOW];
    assert.deepEqual(await requestPasswordReset({ email: "sam@example.com" }), { success: true });
    assert.equal(invites.length, 0);
    assert.equal(state.inserted.filter((i) => i.table === "verification_tokens").length, 1);
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["password_reset_requested", "email=sent"]]);
  });
});

describe("rate limits", () => {
  it("the reset form's own limit (5 an hour, one every 2 minutes) still comes first: no invitation, nothing recorded", async () => {
    state.rows.audit_logs = [{ sent: 5, last: new Date(Date.now() - 10 * 60 * 1000) }];
    state.rows.interpreters = [SHADOW];
    assert.deepEqual(await requestPasswordReset({ email: "sam@example.com" }), { success: true });
    state.rows.audit_logs = [{ sent: 1, last: new Date(Date.now() - 30 * 1000) }];
    assert.deepEqual(await requestPasswordReset({ email: "sam@example.com" }), { success: true });
    assert.equal(invites.length, 0);
    assert.deepEqual(audits(), []);
  });

  it("the invitation's own pace (one every 2 minutes per interpreter) holds it back; the answer is still the usual success", async () => {
    state.rows.users = [];
    state.rows.interpreters = [SHADOW];
    state.counts.audit_logs = 1;
    assert.deepEqual(await requestPasswordReset({ email: "sam@example.com" }), { success: true });
    assert.equal(invites.length, 0);
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["password_reset_requested", "no account; invite=not_sent"]]);
  });
});
