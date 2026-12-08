import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { agency, install, interpreter, renderWhere, reset, state } from "../availability/harness";
import { DEFAULT_AGENCY_NAME } from "@/lib/agency";
import { buildSignupEmail } from "@/lib/signup/emails";
import type { SignupMailer } from "@/lib/signup/emails";

/** Inviting a roster interpreter to the portal: the verified sign-up link, sent by the agency, never revealing who has an account. */

type Result = { success: true; message: string } | { success: false; error: string };
type Lib = typeof import("@/lib/rosterInvite");
let lib: Lib;
let resend: (id: string) => Promise<Result>;
let addExternal: (input: { name: string; email: string; phone?: string }) => Promise<{ success: boolean; error?: string; inviteMessage?: string }>;

before(async () => {
  await install();
  lib = await import("@/lib/rosterInvite");
  resend = (await import("@/app/actions/rosterInvite")).resendRosterInvite;
  addExternal = (await import("@/app/actions/addExternalInterpreter")).addExternalInterpreter as unknown as typeof addExternal;
});
beforeEach(reset);

const ID = "5c1d7f0e-8a2b-4c3d-9e4f-1a2b3c4d5e6f";
const NOW = new Date("2026-12-09T18:00:00Z");
const ACTOR = { id: "staff-1", email: "staff@agency.test" };
const shadow = (over: Record<string, unknown> = {}) => ({ id: ID, name: "Sam Rivera", email: "Sam@Example.com", phone: null, userId: null, ...over });

function fakeMailer(fail = false) {
  const calls: { kind: string; to: string; link?: string; agencyName?: string }[] = [];
  const mailer: SignupMailer & { invite: (to: string, link: string, agencyName: string) => Promise<void> } = {
    link: async (to, link) => { calls.push({ kind: "link", to, link }); },
    haveAccount: async (to) => { if (fail) throw new Error("ses"); calls.push({ kind: "haveAccount", to }); },
    profileElsewhere: async (to) => { calls.push({ kind: "profileElsewhere", to }); },
    invite: async (to, link, agencyName) => { if (fail) throw new Error("ses"); calls.push({ kind: "invite", to, link, agencyName }); },
  };
  return { mailer, calls };
}
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);
const audits = () => inserted("audit_logs") as { action: string; details: string }[];

describe("the invitation email", () => {
  it("names the agency, says what to do and how long the link lasts", () => {
    const mail = buildSignupEmail({ kind: "invite", link: "https://x.test/signup/interpreter/confirm?token=abc", agencyName: "Evergreen Interpreting" });
    assert.equal(mail.subject, "You're invited to terpDESK");
    assert.ok(mail.text.startsWith("Evergreen Interpreting added you to its interpreter roster on terpDESK."));
    assert.ok(mail.text.includes("Accept and set password: https://x.test/signup/interpreter/confirm?token=abc"));
    assert.match(mail.text, /7 days/);
    assert.ok(!mail.html.includes(String.fromCharCode(0x2014)) && !mail.text.includes(String.fromCharCode(0x2014)));
  });
});

describe("inviteThrottle", () => {
  it("allows one every two minutes and five a day", () => {
    assert.equal(lib.inviteThrottle(0, 0), "ok");
    assert.equal(lib.inviteThrottle(1, 1), "cooldown");
    assert.equal(lib.inviteThrottle(0, 5), "daily");
  });
});

describe("inviting a shadow profile", () => {
  it("stores only the hash of a 7-day link, mails it with the agency's name, then retires only earlier INVITATIONS for the address", async () => {
    const { mailer, calls } = fakeMailer();
    const r = await lib.inviteRosterMember(shadow(), ACTOR, { now: NOW, mailer });
    assert.deepEqual(r, { success: true, message: "Invitation sent to sam@example.com." });
    const [row] = inserted("interpreter_signups");
    assert.equal(calls.length, 1);
    assert.deepEqual([calls[0].kind, calls[0].to, calls[0].agencyName], ["invite", "sam@example.com", DEFAULT_AGENCY_NAME]);
    const token = calls[0].link?.match(/\/signup\/interpreter\/confirm\?token=([a-f0-9]{64})$/)?.[1] ?? "";
    assert.equal(row.tokenHash, createHash("sha256").update(token).digest("hex"));
    assert.deepEqual([row.email, row.name, row.phone, row.ipHash], ["sam@example.com", "Sam Rivera", "", lib.INVITE_IP_HASH]);
    assert.equal((row.expiresAt as Date).getTime(), NOW.getTime() + lib.INVITE_TTL_MS);
    assert.equal(lib.INVITE_TTL_MS, 7 * 24 * 60 * 60 * 1000);
    // The new link exists before older ones go, and a public sign-up link the person asked for themselves is left alone.
    assert.ok(state.ops.indexOf("insert:interpreter_signups") < state.ops.indexOf("delete:interpreter_signups"));
    const del = state.wheres.find((w) => w.table === "interpreter_signups");
    assert.ok(del);
    const params = (await renderWhere(del.condition)).params;
    assert.ok(params.includes("sam@example.com") && params.includes(lib.INVITE_IP_HASH) && params.includes(row.tokenHash), JSON.stringify(params));
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["roster_invite_sent", `interpreterId=${ID}`]]);
  });
  it("when the address already has a login, sends the existing have-an-account email instead and answers exactly the same", async () => {
    state.rows.users = [{ id: "u-9" }];
    const { mailer, calls } = fakeMailer();
    assert.deepEqual(await lib.inviteRosterMember(shadow(), ACTOR, { now: NOW, mailer }), { success: true, message: "Invitation sent to sam@example.com." });
    assert.deepEqual(calls.map((c) => c.kind), ["haveAccount"]);
    assert.deepEqual(inserted("interpreter_signups"), []);
  });
  it("refuses, and sends nothing, for someone registered, a placeholder address, or right after the last invitation", async () => {
    const { mailer, calls } = fakeMailer();
    assert.deepEqual(await lib.inviteRosterMember(shadow({ userId: "u-1" }), ACTOR, { now: NOW, mailer }), { success: false, error: "They already have portal access." });
    assert.deepEqual(await lib.inviteRosterMember(shadow({ email: "no-email-0123456789abcdef@no-email.invalid" }), ACTOR, { now: NOW, mailer }), { success: false, error: "Add their email address first." });
    state.counts.audit_logs = 1;
    assert.deepEqual(await lib.inviteRosterMember(shadow(), ACTOR, { now: NOW, mailer }), { success: false, error: "An invitation was just sent. Try again in a couple of minutes." });
    assert.deepEqual(calls, []);
    assert.deepEqual(inserted("interpreter_signups"), []);
  });
  it("says so when the email cannot be sent, records nothing as sent, and keeps the earlier invitation working (only the unsent row goes)", async () => {
    const { mailer } = fakeMailer(true);
    assert.deepEqual(await lib.inviteRosterMember(shadow(), ACTOR, { now: NOW, mailer }), { success: false, error: "We could not send the invitation. Try again." });
    assert.deepEqual(audits(), []);
    const [row] = inserted("interpreter_signups");
    const deletes = state.wheres.filter((w) => w.table === "interpreter_signups");
    assert.equal(deletes.length, 1);
    assert.deepEqual((await renderWhere(deletes[0].condition)).params, [row.tokenHash]);
  });
});

describe("sendRosterInvite (Resend invite)", () => {
  it("only for someone on this agency's roster", async () => {
    const { mailer, calls } = fakeMailer();
    assert.deepEqual(await lib.sendRosterInvite(ID, ACTOR, { now: NOW, mailer }), { success: false, error: "That interpreter isn't on your roster." });
    assert.deepEqual(calls, []);
  });
  it("invites the person the roster read finds", async () => {
    state.rows.interpreters = [shadow()];
    const { mailer, calls } = fakeMailer();
    assert.equal((await lib.sendRosterInvite(ID, ACTOR, { now: NOW, mailer })).success, true);
    assert.deepEqual(calls.map((c) => c.kind), ["invite"]);
  });
  it("the action is for agency staff, with a real id", async () => {
    assert.deepEqual(await resend(ID), { success: false, error: "You don't have permission to do this." });
    state.session = interpreter(ID);
    assert.deepEqual(await resend(ID), { success: false, error: "You don't have permission to do this." });
    state.session = agency();
    assert.deepEqual(await resend("not-a-uuid"), { success: false, error: "Invalid request." });
    assert.deepEqual(state.ops, []);
  });
});

describe("adding one interpreter", () => {
  it("invites them right away and tells the agency what happened", async () => {
    state.session = agency();
    const r = await addExternal({ name: "Riley Test", email: "riley.test@example.com" });
    assert.equal(r.success, true);
    assert.equal(r.inviteMessage, "Invitation sent to riley.test@example.com.");
    assert.equal(inserted("interpreter_signups").length, 1);
  });
  it("refuses an address that already has a profile elsewhere without saying whether an account exists", async () => {
    state.session = agency();
    state.rows.interpreters = [{ id: "x-1", name: "Someone", email: "taken@example.com" }];
    const r = await addExternal({ name: "Riley Test", email: "taken@example.com" });
    assert.deepEqual([r.success, r.error], [false, "We can't add that address. If they already use terpDESK, ask them to join with your join code."]);
    assert.deepEqual(inserted("interpreter_signups"), []);
  });
});

describe("the public sign-up limits", () => {
  it("never count agency invitations: the daily cap and the per-address counts leave invitation rows out", async () => {
    const { readSignupCounts, INVITE_IP_HASH } = await import("@/lib/signup/throttle");
    assert.equal(INVITE_IP_HASH, lib.INVITE_IP_HASH);
    state.rows.interpreter_signups = [{ emailRecent: 0, emailHour: 0, ipHour: 0, ipDay: 0, allDay: 0 }];
    await readSignupCounts("sam@example.com", "f".repeat(64), NOW);
    const where = state.wheres.find((w) => w.table === "interpreter_signups");
    assert.ok(where);
    const rendered = await renderWhere(where.condition);
    assert.ok(rendered.params.includes(INVITE_IP_HASH), JSON.stringify(rendered.params));
    assert.match(rendered.sql, /<>/);
  });
});

describe("a corrected address", () => {
  it("forgets the links sent to the old address, so a mistyped invitation stops working", async () => {
    await lib.forgetInvitesFor((await import("@/db")).db, "Old@Example.com");
    const del = state.wheres.find((w) => w.table === "interpreter_signups");
    assert.ok(del);
    assert.deepEqual((await renderWhere(del.condition)).params, ["old@example.com"]);
  });
  it("is what the shadow-profile email edit calls with the old address, inside its transaction", () => {
    const src = readFileSync(join(process.cwd(), "src", "app", "actions", "updateInterpreterDetails.ts"), "utf8");
    assert.match(src, /await forgetInvitesFor\(tx, currentEmail\)/);
  });
});

describe("the Resend invite button", () => {
  const draw = async (over: Record<string, unknown>) => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    (globalThis as { React?: unknown }).React = React;
    const { RosterTab } = await import("@/components/interpreters/RosterTab");
    const item = { id: ID, name: "Sam Rivera", email: "sam@example.com", phone: null, userId: null, rosterAgencyId: null, createdAt: new Date(0), updatedAt: new Date(0), ...over };
    return renderToStaticMarkup(React.createElement(RosterTab, { items: [item], searchQuery: "", onManage: () => undefined, onAddExternal: () => undefined, onNotice: () => undefined }));
  };
  it("is on a shadow profile with a real address, named for the person", async () => {
    assert.match(await draw({}), /<button[^>]*aria-label="Resend invite to Sam Rivera"/);
  });
  it("is not offered to someone who already signs in, or who has no email on file", async () => {
    assert.ok(!(await draw({ userId: "u-1" })).includes("Resend invite"));
    assert.ok(!(await draw({ email: "no-email-0123456789abcdef@no-email.invalid" })).includes("Resend invite"));
  });
});
