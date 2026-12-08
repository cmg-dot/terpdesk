import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, renderWhere, reset, state } from "../availability/harness";

/** An agency asks; the interpreter approves from their current address; the new address confirms; only then does the sign-in change. */

type Lib = typeof import("@/app/actions/emailChange");
let actions: Lib;
let mails: typeof import("@/lib/emailChangeEmails");
let sent: { kind: string; to: string; args: unknown[] }[] = [];

before(async () => {
  await install();
  mock.module("next/headers", { namedExports: { cookies: () => ({ set: () => undefined }), headers: () => new Headers() } });
  const { db } = await import("@/db");
  (db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).transaction = async (fn) => fn(db);
  mails = await import("@/lib/emailChangeEmails");
  for (const kind of ["approve", "confirm", "changed"] as const) {
    mock.method(mails.emailChangeMailer, kind, async (to: string, ...args: unknown[]) => {
      if (failing === kind) throw new Error("ses");
      sent.push({ kind, to, args });
    });
  }
  actions = await import("@/app/actions/emailChange");
});
let failing: string | null = null;
beforeEach(() => {
  reset();
  sent = [];
  failing = null;
});

const PROFILE = "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const LOGIN = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const OLD = "jordan.home@example.com";
const NEW = "jordan@agency.org";
const TOKEN = "c3".repeat(32);
const HOUR = 60 * 60 * 1000;
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);
const updated = (table: string) => state.updated.filter((u) => u.table === table).map((u) => u.set as Record<string, unknown>);
const audits = () => inserted("audit_logs") as { action: string; details: string; userEmail?: string }[];
const registered = () => {
  state.rows.interpreters = [{ id: PROFILE, userId: LOGIN, email: OLD }];
  state.rows.users = [{ id: LOGIN, email: OLD, role: "interpreter", name: "Jordan Ellis" }];
};
const form = (token = TOKEN): FormData => {
  const data = new FormData();
  data.set("token", token);
  return data;
};
const destination = async (run: () => Promise<never>): Promise<string> => {
  try {
    await run();
  } catch (err) {
    const digest = (err as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw err;
  }
  throw new Error("no redirect");
};

describe("the emails", () => {
  it("mask the new address in the notice to the old one", () => {
    assert.equal(mails.maskEmail("jordan.ellis@agency.org"), "j***@agency.org");
  });
  it("say who asked and what to do, with no em dash", () => {
    const approve = mails.buildEmailChangeEmail({ kind: "approve", link: "https://x.test/email-change/approve?token=t", newEmail: NEW, agencyName: "Evergreen Interpreting" });
    assert.equal(approve.subject, "Approve a change to your terpDESK sign-in email");
    assert.ok(approve.text.includes("Evergreen Interpreting") && approve.text.includes(NEW) && approve.text.includes("Approve the change: https://x.test/email-change/approve?token=t"));
    const confirm = mails.buildEmailChangeEmail({ kind: "confirm", link: "https://x.test/email-change/confirm?token=t" });
    assert.equal(confirm.subject, "Confirm your new terpDESK sign-in email");
    const changed = mails.buildEmailChangeEmail({ kind: "changed", maskedNewEmail: "j***@agency.org" });
    assert.ok(changed.text.includes("j***@agency.org"));
    for (const m of [approve, confirm, changed]) assert.ok(!m.text.includes(String.fromCharCode(0x2014)));
  });
  it("the approve email says plainly that whoever uses the new address could open the account, and to approve only if it is theirs alone", () => {
    const approve = mails.buildEmailChangeEmail({ kind: "approve", link: "https://x.test/a", newEmail: NEW, agencyName: "Evergreen Interpreting" });
    assert.ok(approve.text.includes("Whoever uses that address will be able to reset your password and open your account, including your private records (CEUs, invoices, mileage)."), approve.text);
    assert.ok(approve.text.includes("Approve only if that inbox is yours alone."));
  });
});

describe("the agency's request", () => {
  const ask = (newEmail = NEW) => actions.requestInterpreterEmailChange({ interpreterId: PROFILE, newEmail });
  it("is for agency staff only", async () => {
    assert.deepEqual(await ask(), { success: false, error: "You don't have permission to do this." });
    state.session = interpreter(PROFILE);
    assert.deepEqual(await ask(), { success: false, error: "You don't have permission to do this." });
    assert.deepEqual(state.ops, []);
  });
  it("only for someone on the roster who has a sign-in", async () => {
    state.session = agency();
    assert.deepEqual(await ask(), { success: false, error: "That interpreter isn't on your roster." });
    state.rows.interpreters = [{ id: PROFILE, userId: null, email: OLD }];
    assert.deepEqual(await ask(), { success: false, error: "They don't have a sign-in yet. Edit their email directly." });
  });
  it("refuses their own address (in any case), a placeholder, and an address someone else uses, without saying who", async () => {
    state.session = agency();
    registered();
    assert.deepEqual(await ask("Jordan.Home@Example.com"), { success: false, error: "Please fix the email.", fieldError: "That's already their email." });
    assert.deepEqual(await ask("no-email-0123456789abcdef@no-email.invalid"), { success: false, error: "Please fix the email.", fieldError: "Enter a real email address." });
    state.rows.users = [{ id: LOGIN, email: OLD, role: "interpreter", name: "Jordan Ellis" }, { id: "someone-else" }];
    assert.deepEqual(await ask(), { success: false, error: "Please fix the email.", fieldError: "That address can't be used. Choose another." });
    assert.deepEqual(sent, []);
  });
  it("waits a couple of minutes between requests", async () => {
    state.session = agency();
    registered();
    state.counts.audit_logs = 1;
    assert.deepEqual(await ask(), { success: false, error: "A request was just sent. Try again in a couple of minutes." });
  });
  it("emails the approve link to the CURRENT address, never the new one, and audits without addresses", async () => {
    state.session = agency();
    registered();
    assert.deepEqual(await ask("Jordan@Agency.org"), { success: true, message: "Request sent. They approve it from their current email, then confirm the new address." });
    const [row] = inserted("verification_tokens");
    assert.equal(row.identifier, `email-change-approve:${LOGIN}:${NEW}`);
    assert.equal(sent.length, 1);
    assert.deepEqual([sent[0].kind, sent[0].to], ["approve", OLD]);
    assert.match(String(sent[0].args[0]), /\/email-change\/approve\?token=[a-f0-9]{64}$/);
    assert.equal(sent[0].args[1], NEW);
    const [audit] = audits();
    assert.equal(audit.action, "email_change_requested");
    assert.ok(!audit.details.includes("@"));
    // The sent link replaces any earlier change, and only after the send.
    assert.ok(state.ops.indexOf("insert:verification_tokens") < state.ops.indexOf("delete:verification_tokens"));
    assert.deepEqual((await renderWhere(state.wheres.filter((w) => w.table === "verification_tokens")[0].condition)).params, [`email-change-%:${LOGIN}:%`, row.token]);
  });
  it("leaves a change that is already waiting alone when the new email cannot be sent: only the unsent link is dropped", async () => {
    state.session = agency();
    registered();
    failing = "approve";
    assert.deepEqual(await ask(), { success: false, error: "We could not send the request. Try again." });
    const [row] = inserted("verification_tokens");
    const deletes = state.wheres.filter((w) => w.table === "verification_tokens");
    assert.equal(deletes.length, 1);
    assert.deepEqual((await renderWhere(deletes[0].condition)).params, [row.token]);
    assert.deepEqual(audits(), []);
  });
});

describe("approving (the link at the current address)", () => {
  const approve = (token = TOKEN) => destination(() => actions.approveEmailChange(form(token)));
  it("refuses a bad link and changes nothing", async () => {
    assert.equal(await approve("nope"), "/email-change/approve?error=invalid");
    state.returning.verification_tokens = [];
    assert.equal(await approve(), "/email-change/approve?error=invalid");
    assert.deepEqual(inserted("verification_tokens"), []);
  });
  it("stops if the new address was taken in the meantime", async () => {
    registered();
    state.rows.users = [{ id: LOGIN, email: OLD, role: "interpreter" }, { id: "someone-else" }];
    state.returning.verification_tokens = [{ identifier: `email-change-approve:${LOGIN}:${NEW}`, expires: new Date(Date.now() + HOUR) }];
    assert.equal(await approve(), "/email-change/approve?error=taken");
    assert.deepEqual(sent, []);
  });
  it("sends the confirm link to the NEW address and says to check it", async () => {
    registered();
    state.returning.verification_tokens = [{ identifier: `email-change-approve:${LOGIN}:${NEW}`, expires: new Date(Date.now() + HOUR) }];
    assert.equal(await approve(), "/email-change/approve?sent=1");
    assert.deepEqual([sent[0].kind, sent[0].to], ["confirm", NEW]);
    assert.match(String(sent[0].args[0]), /\/email-change\/confirm\?token=[a-f0-9]{64}$/);
    assert.equal(inserted("verification_tokens")[0].identifier, `email-change-confirm:${LOGIN}:${NEW}`);
    assert.deepEqual(audits().map((a) => a.action), ["email_change_approved"]);
  });
  it("says so when the confirm email cannot be sent", async () => {
    registered();
    failing = "confirm";
    state.returning.verification_tokens = [{ identifier: `email-change-approve:${LOGIN}:${NEW}`, expires: new Date(Date.now() + HOUR) }];
    assert.equal(await approve(), "/email-change/approve?error=send");
    const [row] = inserted("verification_tokens");
    const deletes = state.wheres.filter((w) => w.table === "verification_tokens");
    assert.deepEqual((await renderWhere(deletes[deletes.length - 1].condition)).params, [row.token]);
  });
});

describe("confirming (the link at the new address)", () => {
  const confirm = () => destination(() => actions.confirmEmailChange(form()));
  const ready = () => {
    registered();
    state.returning.verification_tokens = [{ identifier: `email-change-confirm:${LOGIN}:${NEW}`, expires: new Date(Date.now() + HOUR) }];
    state.returning.users = [{ id: LOGIN }];
  };
  it("refuses a link of the other stage", async () => {
    registered();
    state.returning.verification_tokens = [];
    assert.equal(await confirm(), "/email-change/confirm?error=invalid");
    assert.deepEqual(updated("users"), []);
  });
  it("stops, writing nothing, when the address was taken (also when the unique index catches a race)", async () => {
    ready();
    state.rows.users = [{ id: LOGIN, email: OLD, role: "interpreter" }, { id: "someone-else" }];
    assert.equal(await confirm(), "/email-change/confirm?error=taken");
    assert.deepEqual(updated("users"), []);
    ready();
    state.writeErrors.users = Object.assign(new Error("dup"), { code: "23505" });
    assert.equal(await confirm(), "/email-change/confirm?error=taken");
    assert.deepEqual(sent, []);
  });
  it("changes the sign-in and the profile together, ends every session, clears old links, tells the old address and goes to sign-in", async () => {
    ready();
    assert.equal(await confirm(), "/login/interpreter?emailChanged=true");
    assert.equal(updated("users")[0].email, NEW);
    assert.equal(updated("interpreters")[0].email, NEW);
    assert.equal(inserted("user_security")[0].userId, LOGIN);
    assert.ok(state.ops.filter((op) => op === "delete:verification_tokens").length >= 3, "the confirm link, the other change links, and the old address's reset and claim links");
    assert.deepEqual([sent[0].kind, sent[0].to, sent[0].args[0]], ["changed", OLD, "j***@agency.org"]);
    const actions = audits().map((a) => a.action);
    assert.deepEqual(actions.slice(0, 2), ["interpreter_email_changed", "password_reset_completed"]);
    assert.ok(!audits()[0].details.includes("@"));
    assert.equal(audits()[1].userEmail, NEW);
    // One row per agency admin, inserted as an array.
    const [notice] = (state.inserted.find((i) => i.table === "notifications")?.values ?? []) as Record<string, unknown>[];
    assert.deepEqual([notice?.title, notice?.href], ["Email change confirmed", `/interpreters/${PROFILE}`]);
  });
});
