import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import bcrypt from "bcryptjs";
import { install, interpreter, renderWhere, reset, state } from "../availability/harness";

/** Confirming a profile claim sets a new password, so whoever registered an address first cannot keep a way in. */

let verifyClaim: (form: FormData) => Promise<never>;
let cookieWrites: { name: string; value: string; options: Record<string, unknown> }[] = [];

before(async () => {
  await install();
  mock.module("next/headers", {
    namedExports: {
      cookies: () => ({ set: (name: string, value: string, options: Record<string, unknown>) => cookieWrites.push({ name, value, options }) }),
      headers: () => new Headers(),
    },
  });
  const { db } = await import("@/db");
  const fake = db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> };
  fake.transaction = async (fn) => fn(db);
  verifyClaim = (await import("@/app/actions/verifyClaim")).verifyClaim;
});
beforeEach(() => {
  reset();
  cookieWrites = [];
});

const TOKEN = "b2".repeat(32);
const PASSWORD = "Correct-horse-9!";
const form = (over: Record<string, string> = {}): FormData => {
  const data = new FormData();
  for (const [key, value] of Object.entries({ token: TOKEN, password: PASSWORD, confirmPassword: PASSWORD, ...over })) data.set(key, value);
  return data;
};
const ready = (profileOwner: string | null = null) => {
  state.rows.verification_tokens = [{ identifier: "sam@example.com", token: "hash", expires: new Date(Date.now() + 3_600_000) }];
  state.rows.users = [{ id: "u-1", name: "Sam Rivera" }];
  state.rows.interpreters = [{ id: "p-1", userId: profileOwner }];
  state.returning.interpreters = [{ id: "p-1" }];
};
/** Where the action sent the browser. */
const destination = async (data: FormData): Promise<string> => {
  try {
    await verifyClaim(data);
  } catch (err) {
    const digest = (err as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw err;
  }
  throw new Error("no redirect");
};
const passwords = () => state.updated.filter((u) => u.table === "users").map((u) => u.set as { passwordHash: string });
const ended = () => state.inserted.filter((i) => i.table === "user_security").map((i) => i.values as { userId: string; keptSessionId: string | null });

describe("the first confirmation of a claim", () => {
  it("sets the chosen password, ends that login's sessions, links the profile and goes to sign-in", async () => {
    ready();
    assert.equal(await destination(form()), "/login/interpreter?claimed=true");
    const [set] = passwords();
    assert.ok(await bcrypt.compare(PASSWORD, set.passwordHash));
    assert.deepEqual(ended().map((e) => [e.userId, e.keptSessionId]), [["u-1", null]]);
    assert.ok(state.ops.indexOf("update:interpreters") < state.ops.indexOf("update:users"), "the password changes only once the link has been won");
    assert.ok(state.inserted.some((i) => i.table === "audit_logs" && (i.values as { action: string }).action === "interpreter_profile_claimed"));
    assert.ok(!JSON.stringify(state.inserted).includes(PASSWORD));
  });
  it("clears earlier failed sign-ins, as a password reset does, so the owner is not locked out", async () => {
    ready();
    await destination(form());
    const cleared = state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; userEmail: string; details: string }).filter((a) => a.action === "password_reset_completed");
    assert.deepEqual(cleared.map((a) => [a.userEmail, a.details]), [["sam@example.com", "via=profile_claim"]]);
  });
  it("changes the password of that login only", async () => {
    ready();
    await destination(form());
    const conditions = await Promise.all(state.wheres.filter((w) => w.table === "users").map((w) => renderWhere(w.condition)));
    assert.ok(conditions.some((c) => /"id" = \$1/.test(c.sql) && c.params[0] === "u-1"));
  });
  it("clears this browser's session when it belongs to that login, so sign-in does not bounce", async () => {
    ready();
    state.session = { user: { id: "u-1", role: "interpreter", interpreterId: null } };
    await destination(form());
    assert.deepEqual(cookieWrites.map((c) => [c.name, c.value, c.options.maxAge, c.options.secure]), [
      ["next-auth.session-token", "", 0, false],
      ["__Secure-next-auth.session-token", "", 0, true],
    ]);
  });
  it("leaves anyone else's session alone", async () => {
    ready();
    state.session = interpreter("p-9");
    await destination(form());
    assert.deepEqual(cookieWrites, []);
  });
});

describe("refusals and replays change no password", () => {
  it("a short or mismatched password: back to the form, nothing read, the link kept", async () => {
    ready();
    const mistakes: Record<string, string>[] = [{ password: "short", confirmPassword: "short" }, { confirmPassword: "Correct-horse-8!" }];
    for (const over of mistakes) {
      assert.equal(await destination(form(over)), `/verify-claim?token=${TOKEN}&retry=password`);
    }
    assert.deepEqual(state.ops, []);
  });
  it("a replay inside the grace time (already linked to this login)", async () => {
    ready("u-1");
    assert.equal(await destination(form()), "/login/interpreter?claimed=true");
    assert.deepEqual([passwords(), ended(), cookieWrites], [[], [], []]);
    assert.ok(!state.inserted.some((i) => i.table === "audit_logs" && (i.values as { action: string }).action === "password_reset_completed"), "a replay clears nothing");
  });
  it("a profile on another account", async () => {
    ready("u-9");
    assert.equal(await destination(form()), "/verify-claim?error=unavailable");
    assert.deepEqual([passwords(), ended()], [[], []]);
  });
  it("a claim lost to someone a moment earlier", async () => {
    ready();
    state.returning.interpreters = [];
    assert.equal(await destination(form()), "/verify-claim?error=unavailable");
    assert.deepEqual([passwords(), ended()], [[], []]);
  });
  it("an unknown or expired link, and a malformed token", async () => {
    assert.equal(await destination(form()), "/verify-claim?error=invalid");
    ready();
    state.rows.verification_tokens = [{ identifier: "sam@example.com", token: "hash", expires: new Date(Date.now() - 1000) }];
    assert.equal(await destination(form()), "/verify-claim?error=expired");
    assert.equal(await destination(form({ token: "nope" })), "/verify-claim?error=invalid");
    assert.deepEqual(passwords(), []);
  });
});

describe("the screens", () => {
  const read = (...parts: string[]): string => readFileSync(join(process.cwd(), "src", ...parts), "utf8");
  it("the confirm form asks for the password twice", () => {
    const source = read("components", "auth", "ConfirmClaimForm.tsx");
    for (const part of ['name="password"', 'name="confirmPassword"', "PasswordRequirements", "The passwords do not match.", "Set password and connect my profile"]) assert.ok(source.includes(part), part);
  });
  it("the page keeps the form after a password retry and sends no referrer", () => {
    const page = read("app", "verify-claim", "page.tsx");
    assert.ok(page.includes('searchParams.retry === "password"') && page.includes('referrer: "no-referrer"'));
  });
  it("sign-in says the password was set", () => {
    assert.match(read("hooks", "useLoginFlow.ts"), /setClaimed\(params\.get\("claimed"\) === "true"\)/);
    assert.ok(read("components", "auth", "LoginCredentialsStep.tsx").includes("Password set. Please sign in."));
  });
});
