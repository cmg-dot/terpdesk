import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { install, renderWhere, reset, state } from "../availability/harness";

/** Email-change links: two stages, one pending change per login, stored only as hashes, never spent by opening the page. */

type Lib = typeof import("@/lib/emailChange");
let lib: Lib;
let db: Parameters<Lib["consumeEmailChangeToken"]>[0];

before(async () => {
  await install();
  const real = (await import("@/db")).db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> };
  // The harness has no transactions: run the callback on the same fake (as tests/signup/complete.test.ts does).
  real.transaction = async (fn) => fn(real);
  lib = await import("@/lib/emailChange");
  db = real as unknown as typeof db;
});
beforeEach(reset);

const USER = "0f6c2d1e-3a4b-4c5d-8e6f-7a8b9c0d1e2f";
const TOKEN = "b2".repeat(32);
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const HOUR = 60 * 60 * 1000;

describe("identifiers", () => {
  it("name the stage, the login and the lower-cased new address, and read back", () => {
    const id = lib.emailChangeIdentifier("approve", USER, "Jordan@Agency.org");
    assert.equal(id, `email-change-approve:${USER}:jordan@agency.org`);
    assert.deepEqual(lib.parseEmailChangeIdentifier(id), { stage: "approve", userId: USER, newEmail: "jordan@agency.org" });
    assert.deepEqual(lib.parseEmailChangeIdentifier(lib.emailChangeIdentifier("confirm", USER, "a@b.org")), { stage: "confirm", userId: USER, newEmail: "a@b.org" });
  });
  it("are never confused with a reset link, a claim link or an unknown stage", () => {
    for (const other of ["password-reset:jordan@agency.org", "jordan@agency.org", `email-change-cancel:${USER}:a@b.org`, `email-change-approve:${USER}:`]) {
      assert.equal(lib.parseEmailChangeIdentifier(other), null, other);
    }
  });
  it("last 72 hours to approve and 24 hours to confirm", () => {
    assert.deepEqual(lib.EMAIL_CHANGE_TTL_MS, { approve: 72 * HOUR, confirm: 24 * HOUR });
  });
});

describe("issuing", () => {
  it("stores only the hash and removes nothing yet: an earlier change keeps working until this link has actually been emailed", async () => {
    const before = Date.now();
    const raw = await lib.issueEmailChangeToken("approve", USER, "Jordan@Agency.org");
    assert.match(raw, /^[a-f0-9]{64}$/);
    const row = state.inserted.find((i) => i.table === "verification_tokens")?.values as { identifier: string; token: string; expires: Date };
    assert.deepEqual([row.identifier, row.token], [`email-change-approve:${USER}:jordan@agency.org`, sha(raw)]);
    assert.ok(row.expires.getTime() >= before + 72 * HOUR && row.expires.getTime() <= Date.now() + 72 * HOUR);
    assert.ok(!state.ops.includes("delete:verification_tokens"));
  });
  it("once sent, retires every other change for this login but keeps the new one", async () => {
    await lib.retireOtherEmailChangeTokens(USER, TOKEN);
    const rendered = await renderWhere(state.wheres[0].condition);
    assert.match(rendered.sql, /like[\s\S]*<>/i);
    assert.deepEqual(rendered.params, [`email-change-%:${USER}:%`, sha(TOKEN)]);
  });
  it("when the send fails, drops only the unsent link", async () => {
    await lib.dropEmailChangeToken(TOKEN);
    assert.deepEqual((await renderWhere(state.wheres[0].condition)).params, [sha(TOKEN)]);
  });
});

describe("reading a link (opening the page)", () => {
  it("never spends it, and tells a good link from a bad or old one", async () => {
    state.rows.verification_tokens = [{ identifier: `email-change-approve:${USER}:jordan@agency.org`, expires: new Date(Date.now() + HOUR) }];
    assert.deepEqual(await lib.readEmailChangeLink("approve", TOKEN), { userId: USER, newEmail: "jordan@agency.org" });
    assert.ok(!state.ops.some((op) => op.startsWith("delete:")));
    state.rows.verification_tokens = [{ identifier: `email-change-approve:${USER}:jordan@agency.org`, expires: new Date(Date.now() - 1) }];
    assert.deepEqual(await lib.readEmailChangeLink("approve", TOKEN), { problem: "expired" });
    state.rows.verification_tokens = [];
    assert.deepEqual(await lib.readEmailChangeLink("approve", TOKEN), { problem: "invalid" });
  });
  it("refuses a token of the wrong shape without asking the database", async () => {
    assert.deepEqual(await lib.readEmailChangeLink("approve", "b2".repeat(31) + "b"), { problem: "invalid" });
    assert.deepEqual(state.ops, []);
  });
});

describe("spending a link (the button)", () => {
  it("deletes by the hash and only within its own stage, so an approve link pasted into the confirm page is refused", async () => {
    state.returning.verification_tokens = [];
    assert.deepEqual(await lib.consumeEmailChangeToken(db, "confirm", TOKEN), { problem: "invalid" });
    const rendered = await renderWhere(state.wheres[0].condition);
    assert.ok(rendered.params.includes(sha(TOKEN)));
    assert.ok(rendered.params.includes("email-change-confirm:%"));
  });
  it("returns the login and the new address, and refuses an expired one", async () => {
    state.returning.verification_tokens = [{ identifier: `email-change-confirm:${USER}:jordan@agency.org`, expires: new Date(Date.now() + HOUR) }];
    assert.deepEqual(await lib.consumeEmailChangeToken(db, "confirm", TOKEN), { userId: USER, newEmail: "jordan@agency.org" });
    state.returning.verification_tokens = [{ identifier: `email-change-confirm:${USER}:jordan@agency.org`, expires: new Date(Date.now() - 1) }];
    assert.deepEqual(await lib.consumeEmailChangeToken(db, "confirm", TOKEN), { problem: "expired" });
  });
});

describe("the pending change", () => {
  it("is the newest unexpired one, with its stage", async () => {
    state.rows.verification_tokens = [{ identifier: `email-change-confirm:${USER}:jordan@agency.org`, expires: new Date(Date.now() + HOUR) }];
    assert.deepEqual(await lib.pendingEmailChange(USER), { newEmail: "jordan@agency.org", stage: "confirm" });
    state.rows.verification_tokens = [];
    assert.equal(await lib.pendingEmailChange(USER), null);
  });
});
