import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { install, renderWhere, reset, state } from "../availability/harness";
import { termsAndConditions } from "@/lib/legal/termsAndConditions";

/** Confirming a sign-up is the only moment an account or a profile link comes into being. */

type Result = { success: boolean; error?: string; problem?: string; fieldErrors?: Record<string, string> };
let complete: (input: unknown) => Promise<Result>;
let pending: (token: string) => Promise<Record<string, string>>;

before(async () => {
  await install();
  const { db } = await import("@/db");
  const fake = db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> };
  fake.transaction = async (fn) => fn(db);
  const lib = await import("@/lib/signup/complete");
  complete = lib.completeSignup;
  pending = lib.readPendingSignup as unknown as typeof pending;
});
beforeEach(reset);

const TOKEN = "a1".repeat(32);
const ROWS = "interpreter_signups";
const PASSWORD = "Correct-horse-9!";
const form = { token: TOKEN, name: "Sam Rivera", phone: "206-555-0100", password: PASSWORD, confirmPassword: PASSWORD, acceptTerms: true };
const row = (over: Record<string, unknown> = {}) => ({ email: "sam@example.com", name: "Sam", phone: "206-555-0100", expiresAt: new Date(Date.now() + 3_600_000), ...over });
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);
const updated = (table: string) => state.updated.filter((u) => u.table === table).map((u) => u.set as Record<string, unknown>);
const audits = () => inserted("audit_logs") as { action: string; details: string }[];
const pgError = (code: string): Error => Object.assign(new Error("pg"), { code });
const ready = (over: Record<string, unknown> = {}) => {
  state.returning[ROWS] = [row(over)];
};
const HAS_ACCOUNT = "You already have an account. Sign in or reset your password.";
const ELSEWHERE = "This profile is already linked to another account. Contact your agency.";
const INVALID = "This link is not valid. It may already have been used. Sign up again below.";
const NOT_READY = "Sign-up is not available yet. Please check back soon.";
const nothingCreated = () => assert.deepEqual([inserted("users"), inserted("interpreters"), updated("interpreters")], [[], [], []]);

describe("a new person", () => {
  it("gets a login, a profile linked to it and a recorded Terms acceptance", async () => {
    ready();
    assert.deepEqual(await complete(form), { success: true });
    const [login] = inserted("users");
    assert.deepEqual([login.email, login.name, login.role, login.accountStatus], ["sam@example.com", "Sam Rivera", "interpreter", "approved"]);
    assert.ok(String(login.passwordHash).startsWith("$2") && (await bcrypt.compare(PASSWORD, String(login.passwordHash))));
    assert.ok(!JSON.stringify(state.inserted).includes(PASSWORD));
    const [profile] = inserted("interpreters");
    assert.deepEqual([profile.email, profile.name, profile.phone], ["sam@example.com", "Sam Rivera", "206-555-0100"]);
    assert.ok(profile.userId);
    assert.equal(inserted("user_terms_acceptances")[0].termsVersion, termsAndConditions.effectiveDate);
    assert.deepEqual(audits().map((a) => a.action), ["interpreter_signup_completed", "password_reset_completed"]);
    assert.match(audits()[0].details, /^interpreterId=[0-9a-f-]+$/);
    // Failed sign-ins before the account existed stop counting, so the new owner can sign in at once.
    assert.equal(audits()[1].details, "via=signup");
  });
  it("spends the token by its hash, and every other link for that address", async () => {
    ready();
    await complete(form);
    const deletes = state.wheres.filter((w) => w.table === ROWS);
    assert.deepEqual((await renderWhere(deletes[0].condition)).params, [createHash("sha256").update(TOKEN).digest("hex")]);
    assert.deepEqual((await renderWhere(deletes[1].condition)).params, ["sam@example.com"]);
    assert.ok(state.ops.indexOf(`delete:${ROWS}`) < state.ops.indexOf("insert:users"));
  });
});

describe("an agency profile waiting to be claimed", () => {
  const claim = () => {
    ready({ email: "a.person@example.com" });
    // The agency typed the address with capitals.
    state.rows.interpreters = [{ id: "p-1", userId: null, email: "A.Person@Example.com" }];
    state.returning.interpreters = [{ id: "p-1" }];
  };
  it("is linked, never duplicated, whatever the capitals (and keeps the agency's phone number)", async () => {
    claim();
    assert.deepEqual(await complete(form), { success: true });
    assert.deepEqual(inserted("interpreters"), []);
    const [link] = updated("interpreters");
    assert.ok(link.userId);
    assert.equal(link.name, "Sam Rivera");
    assert.ok(!("phone" in link));
    const found = state.wheres.find((w) => w.table === "interpreters");
    assert.ok(found);
    const { sql, params } = await renderWhere(found.condition);
    assert.match(sql, /lower\(/);
    assert.deepEqual(params, ["a.person@example.com"]);
  });
  it("only while still unclaimed, and the roster rows learn who owns them", async () => {
    claim();
    await complete(form);
    const conditions = await Promise.all(state.wheres.filter((w) => w.table === "interpreters" || w.table === "agency_interpreters").map((w) => renderWhere(w.condition)));
    assert.ok(conditions.some((c) => /"id" = \$1 and "interpreters"\."user_id" is null/.test(c.sql)));
    assert.ok(conditions.some((c) => /"user_id" is null/.test(c.sql) && /interpreter_id/.test(c.sql)));
    assert.ok(updated("agency_interpreters")[0].userId);
    assert.deepEqual(audits().map((a) => a.action), ["interpreter_signup_completed", "password_reset_completed", "interpreter_profile_claimed"]);
    assert.ok(!JSON.stringify(audits()).includes("Sam"));
  });
  it("lost to another claim a moment earlier: refused", async () => {
    claim();
    state.returning.interpreters = [];
    assert.deepEqual(await complete(form), { success: false, error: ELSEWHERE });
    assert.deepEqual(audits(), []);
  });
});

describe("refusals", () => {
  it("a profile already on another login", async () => {
    ready();
    state.rows.interpreters = [{ id: "p-1", userId: "u-9" }];
    assert.deepEqual(await complete(form), { success: false, error: ELSEWHERE });
    assert.deepEqual([inserted("interpreters"), updated("interpreters"), audits()], [[], [], []]);
  });
  it("a login that already exists", async () => {
    ready();
    state.rows.users = [{ id: "u-1" }];
    assert.deepEqual(await complete(form), { success: false, error: HAS_ACCOUNT });
    nothingCreated();
  });
  it("two confirmations at once end on the same plain message", async () => {
    ready();
    state.writeErrors.users = pgError("23505");
    assert.deepEqual(await complete(form), { success: false, error: HAS_ACCOUNT });
  });
  it("a second press finds no link left", async () => {
    state.returning[ROWS] = [];
    assert.deepEqual(await complete(form), { success: false, error: INVALID, problem: "invalid" });
    nothingCreated();
  });
  it("an expired link", async () => {
    ready({ expiresAt: new Date(Date.now() - 1000) });
    assert.deepEqual(await complete(form), { success: false, error: "This link has expired. Sign up again below.", problem: "expired" });
    nothingCreated();
  });
  it("unticked terms, a weak or mismatched password: nothing is read or written", async () => {
    for (const over of [{ acceptTerms: false }, { password: "short", confirmPassword: "short" }, { confirmPassword: "Correct-horse-8!" }]) {
      const result = await complete({ ...form, ...over });
      assert.ok(!result.success && result.fieldErrors, JSON.stringify(over));
    }
    assert.deepEqual(state.ops, []);
  });
  it("a malformed token is the invalid link", async () => {
    assert.deepEqual(await complete({ ...form, token: "x" }), { success: false, error: INVALID, problem: "invalid" });
    assert.deepEqual(state.ops, []);
  });
  it("says not available yet without 0019, and hides any other failure", async () => {
    ready();
    state.writeErrors[ROWS] = pgError("42P01");
    assert.deepEqual(await complete(form), { success: false, error: NOT_READY });
    state.writeErrors[ROWS] = new Error("boom-secret");
    const failed = await complete(form);
    assert.ok(!failed.success && !JSON.stringify(failed).includes("boom"));
  });
});

describe("reading the link", () => {
  it("shows what was typed, without using the link up", async () => {
    state.rows[ROWS] = [row()];
    assert.deepEqual(await pending(TOKEN), { email: "sam@example.com", name: "Sam", phone: "206-555-0100" });
    assert.ok(!state.ops.some((op) => /^(delete|update|insert):/.test(op)));
  });
  it("says invalid, expired or unavailable", async () => {
    assert.deepEqual(await pending("nope"), { problem: "invalid" });
    assert.deepEqual(await pending(TOKEN), { problem: "invalid" });
    state.rows[ROWS] = [row({ expiresAt: new Date(Date.now() - 1000) })];
    assert.deepEqual(await pending(TOKEN), { problem: "expired" });
    state.errors[ROWS] = pgError("42P01");
    assert.deepEqual(await pending(TOKEN), { problem: "unavailable" });
  });
});

describe("no second way to a session", () => {
  it("the confirm code signs nobody in", () => {
    for (const file of [["lib", "signup", "complete.ts"], ["app", "actions", "signup.ts"]]) {
      const source = readFileSync(join(process.cwd(), "src", ...file), "utf8");
      assert.ok(!/signIn|cookies\(|getServerSession|session-token/.test(source), file.join("/"));
    }
  });
});
