import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, renderWhere, reset, state } from "../availability/harness";
import type * as Store from "@/lib/availabilityShare/store";

/** The link rows: at most five active per interpreter, revoke by both ids, and a view counted in one statement. */

let store: typeof Store;
const executed: unknown[] = [];

before(async () => {
  await install();
  const { db } = await import("@/db");
  const fake = db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown>; execute: (query: unknown) => Promise<unknown[]> };
  fake.transaction = async (fn) => fn(db);
  fake.execute = async (query) => {
    state.ops.push("execute");
    executed.push(query);
    return [];
  };
  store = await import("@/lib/availabilityShare/store");
});
beforeEach(() => {
  reset();
  executed.length = 0;
});

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const LINK = "6908c616-3ea4-477d-ad5c-b0b0cdf643b3";
const TABLE = "availability_share_links";
const HASH = "a".repeat(64);
const input = { interpreterId: ME, label: "Northside school", tokenHash: HASH, expiresAt: new Date("2027-01-05T00:00:00Z") };
const where = async () => {
  const sent = state.wheres.find((w) => w.table === TABLE);
  assert.ok(sent, "the table was filtered");
  return renderWhere(sent.condition);
};
const ACTIVE = /"interpreter_id" = \$1 and "availability_share_links"\."revoked_at" is null and "availability_share_links"\."expires_at" > now\(\)/;

describe("createLink", () => {
  it("locks this interpreter, counts the active links, then inserts", async () => {
    state.counts[TABLE] = 4;
    const made = await store.createLink(input);
    assert.deepEqual(made, { ok: true, id: "00000000-0000-4000-8000-000000000001" });
    assert.deepEqual(state.ops, ["execute", `select:${TABLE}`, `insert:${TABLE}`]);
    const lock = await renderWhere(executed[0]);
    assert.match(lock.sql, /pg_advisory_xact_lock\(hashtext\(\$1\)\)/);
    assert.deepEqual(lock.params, [`share-links:${ME}`]);
    const counted = await where();
    assert.match(counted.sql, ACTIVE);
    assert.deepEqual(counted.params, [ME]);
    assert.deepEqual(state.inserted[0].values, input);
  });
  it("refuses the sixth and inserts nothing", async () => {
    state.counts[TABLE] = 5;
    assert.deepEqual(await store.createLink(input), { ok: false });
    assert.ok(!state.ops.includes(`insert:${TABLE}`));
  });
});

describe("listActiveLinks", () => {
  it("lists only active links, as text dates, and never reads the hash", async () => {
    state.rows[TABLE] = [{ id: LINK, label: "Co-op", createdAt: new Date("2026-12-01T00:00:00Z"), expiresAt: new Date("2027-01-05T00:00:00Z"), lastViewedAt: null }];
    assert.deepEqual(await store.listActiveLinks(ME), [{ id: LINK, label: "Co-op", createdAt: "2026-12-01T00:00:00.000Z", expiresAt: "2027-01-05T00:00:00.000Z", lastViewedAt: null }]);
    assert.deepEqual(state.selects[0].fields, ["id", "label", "createdAt", "expiresAt", "lastViewedAt"]);
    assert.match((await where()).sql, ACTIVE);
  });
});

describe("revokeLink", () => {
  it("is scoped by both ids and only ends a link that is still on", async () => {
    state.returning[TABLE] = [{ id: LINK }];
    assert.equal(await store.revokeLink(ME, LINK), true);
    const sent = await where();
    assert.match(sent.sql, /"id" = \$1 and "availability_share_links"\."interpreter_id" = \$2 and "availability_share_links"\."revoked_at" is null/);
    assert.deepEqual(sent.params, [LINK, ME]);
    assert.ok((state.updated[0].set as { revokedAt: unknown }).revokedAt instanceof Date);
  });
  it("says no when nothing matched", async () => {
    state.returning[TABLE] = [];
    assert.equal(await store.revokeLink(ME, LINK), false);
  });
});

describe("touchLink", () => {
  const row = (windowCount: number) => ({ interpreterId: ME, expiresAt: input.expiresAt, windowCount });

  it("is one statement on a link that is on and unexpired", async () => {
    state.returning[TABLE] = [row(1)];
    assert.deepEqual(await store.touchLink(HASH), { kind: "ok", interpreterId: ME, expiresAt: input.expiresAt });
    assert.deepEqual(state.ops, [`update:${TABLE}`]);
    const sent = await where();
    assert.match(sent.sql, /"token_hash" = \$1 and "availability_share_links"\."revoked_at" is null and "availability_share_links"\."expires_at" > now\(\)/);
    assert.deepEqual(sent.params, [HASH]);
    assert.deepEqual(Object.keys(state.updated[0].set as object).sort(), ["lastViewedAt", "windowCount", "windowStartedAt"]);
  });
  it("allows sixty views an hour and no more", async () => {
    assert.equal(store.SHARE_VIEW_LIMIT, 60);
    state.returning[TABLE] = [row(60)];
    assert.equal((await store.touchLink(HASH)).kind, "ok");
    state.returning[TABLE] = [row(61)];
    assert.deepEqual(await store.touchLink(HASH), { kind: "limited" });
  });
  it("counts in a window that restarts after an hour, and moves last viewed only for an allowed view", async () => {
    state.returning[TABLE] = [row(1)];
    await store.touchLink(HASH);
    const set = state.updated[0].set as Record<string, unknown>;
    const text = async (value: unknown) => (await renderWhere(value)).sql;
    assert.match(await text(set.windowStartedAt), /interval '1 hour'/);
    assert.match(await text(set.windowCount), /window_count" \+ 1/);
    assert.match(await text(set.lastViewedAt), /<= \$\d+ then now\(\)/);
  });
  it("answers unknown when no row matched", async () => {
    state.returning[TABLE] = [];
    assert.deepEqual(await store.touchLink(HASH), { kind: "unknown" });
  });
  it("lets a missing table or any other failure reach the caller", async () => {
    state.writeErrors[TABLE] = Object.assign(new Error("missing"), { code: "42P01" });
    await assert.rejects(() => store.touchLink(HASH), /missing/);
  });
});
