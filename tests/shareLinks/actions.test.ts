import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { agency, install, interpreter, renderWhere, reset, state } from "../availability/harness";
import type * as Actions from "@/app/actions/availabilityShare";

/** The signed-in interpreter's links: their own only, weekly hours first, the secret returned once and written down nowhere. */

let actions: typeof Actions;
before(async () => {
  await install();
  const { db } = await import("@/db");
  const fake = db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> };
  fake.transaction = async (fn) => fn(db);
  process.env.NEXT_PUBLIC_APP_URL = "https://example.test";
  actions = await import("@/app/actions/availabilityShare");
});
beforeEach(reset);

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const OTHER = "9b9b9b9b-d765-42b3-a89a-9ff24274f999";
const LINK = "6908c616-3ea4-477d-ad5c-b0b0cdf643b3";
const LINKS = "availability_share_links";
const RULES = "availability_rules";
const NOT_LINKED = "Connect your interpreter profile (use the link we emailed you) before sharing your times.";
const NOT_READY = "Share links are not set up on this database yet. Please check back soon.";
const NO_HOURS = "Set your usual weekly hours first.";
const LIMIT = "You already have 5 active links. Revoke one to make another.";
const GONE = "That link is already off.";
const FAILED = "We could not do that. Please try again.";
const pg = (code: string): Error => Object.assign(new Error("secret database text"), { code });
const ready = () => {
  state.session = interpreter(ME);
  state.rows[RULES] = [{ id: "r" }];
  state.rows.interpreters = [{ name: "Sam R." }];
};
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);
const audits = () => inserted("audit_logs") as { action: string; details: string; userId: string }[];
const make = (over: Record<string, unknown> = {}) => actions.createShareLink({ label: "Northside school", days: 30, ...over });

describe("who may use them", () => {
  it("only a signed-in interpreter linked to a profile, with nothing read for anyone else", async () => {
    for (const session of [null, agency(), { user: { id: "u", role: "interpreter" as const, interpreterId: null } }]) {
      reset();
      state.session = session;
      assert.deepEqual(await actions.getMyShareLinks(), { status: "not_linked" });
      assert.deepEqual(await make(), { success: false, error: NOT_LINKED });
      assert.deepEqual(await actions.revokeShareLink({ linkId: LINK }), { success: false, error: NOT_LINKED });
      assert.deepEqual(state.ops, []);
    }
  });
});

describe("getMyShareLinks", () => {
  it("answers with the active links, what viewers will be called and whether hours are set", async () => {
    ready();
    assert.deepEqual(await actions.getMyShareLinks(), { status: "ok", links: [], viewerName: "Sam R.", hasWeeklyHours: true });
    const sent = state.wheres.find((w) => w.table === LINKS);
    assert.ok(sent);
    assert.deepEqual((await renderWhere(sent.condition)).params, [ME]);
  });
  it("says not ready before 0020, and hides any other failure", async () => {
    ready();
    state.errors[LINKS] = pg("42P01");
    assert.deepEqual(await actions.getMyShareLinks(), { status: "not_ready" });
    state.errors[LINKS] = pg("08006");
    assert.deepEqual(await actions.getMyShareLinks(), { status: "error" });
  });
});

describe("createShareLink", () => {
  it("returns the address once and stores only the hash of its secret", async () => {
    ready();
    const result = await make({ interpreterId: OTHER });
    assert.ok(result.success && result.url && result.state.status === "ok");
    const match = /^https:\/\/example\.test\/open-times\/([A-Za-z0-9_-]{43})$/.exec(result.success ? (result.url ?? "") : "");
    assert.ok(match);
    const [row] = inserted(LINKS);
    assert.equal(row.tokenHash, createHash("sha256").update(match[1]).digest("hex"));
    assert.deepEqual([row.interpreterId, row.label], [ME, "Northside school"]);
    assert.ok(!JSON.stringify(state.inserted).includes(match[1]));
    assert.deepEqual(audits().map((a) => [a.action, a.details, a.userId]), [["availability_link_created", "linkId=00000000-0000-4000-8000-000000000001; days=30", "login-1"]]);
    assert.ok(!JSON.stringify(audits()).includes("Northside"));
  });
  it("expires after the chosen number of days", async () => {
    for (const days of [7, 30, 90]) {
      reset();
      ready();
      await make({ days });
      const expires = (inserted(LINKS)[0].expiresAt as Date).getTime();
      assert.ok(Math.abs(expires - Date.now() - days * 86_400_000) < 60_000, String(days));
      assert.equal(audits()[0].details.endsWith(`days=${days}`), true);
    }
  });
  it("checks the label and length before anything is read", async () => {
    ready();
    assert.deepEqual(await make({ label: " " }), { success: false, error: "Give the link a label." });
    assert.deepEqual(await make({ days: 365 }), { success: false, error: "Choose 7, 30 or 90 days." });
    assert.deepEqual(state.ops, []);
  });
  it("needs weekly hours first", async () => {
    ready();
    state.rows[RULES] = [];
    assert.deepEqual(await make(), { success: false, error: NO_HOURS });
    assert.deepEqual([inserted(LINKS), audits()], [[], []]);
  });
  it("stops at five", async () => {
    ready();
    state.counts[LINKS] = 5;
    assert.deepEqual(await make(), { success: false, error: LIMIT });
    assert.deepEqual([inserted(LINKS), audits()], [[], []]);
  });
  it("says not ready before 0020, and never passes on database text", async () => {
    ready();
    state.errors[LINKS] = pg("42P01");
    assert.deepEqual(await make(), { success: false, error: NOT_READY });
    state.errors[LINKS] = pg("08006");
    assert.deepEqual(await make(), { success: false, error: FAILED });
  });
  it("still hands over the address when only the list that follows cannot be read", async () => {
    ready();
    state.errors.interpreters = pg("08006");
    const result = await make();
    assert.ok(result.success && result.url);
    assert.deepEqual(result.success ? result.state : null, { status: "error" });
  });
});

describe("revokeShareLink", () => {
  it("ends the interpreter's own link and audits it", async () => {
    ready();
    state.returning[LINKS] = [{ id: LINK }];
    const result = await actions.revokeShareLink({ linkId: LINK });
    assert.ok(result.success);
    const sent = state.wheres.find((w) => w.table === LINKS);
    assert.ok(sent);
    assert.deepEqual((await renderWhere(sent.condition)).params, [LINK, ME]);
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["availability_link_revoked", `linkId=${LINK}`]]);
  });
  it("says it is already off when nothing matched, or the id is not one", async () => {
    ready();
    state.returning[LINKS] = [];
    assert.deepEqual(await actions.revokeShareLink({ linkId: LINK }), { success: false, error: GONE });
    reset();
    ready();
    assert.deepEqual(await actions.revokeShareLink({ linkId: "nope" }), { success: false, error: GONE });
    assert.deepEqual([state.ops, audits()], [[], []]);
  });
  it("says not ready before 0020", async () => {
    ready();
    state.writeErrors[LINKS] = pg("42P01");
    assert.deepEqual(await actions.revokeShareLink({ linkId: LINK }), { success: false, error: NOT_READY });
  });
});
