import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableColumns, getTableName } from "drizzle-orm";

/** Migration 0020 and what the actions accept. */

const sqlText = (): string => readFileSync(join(process.cwd(), "src", "db", "migrations", "manual", "0020_availability_share_links.sql"), "utf8");
const statements = (): string => sqlText().replace(/--.*$/gm, "");

describe("0020_availability_share_links.sql", () => {
  it("makes one table with every column and check", () => {
    const sql = statements().replace(/\s+/g, " ");
    for (const part of [
      "CREATE TABLE IF NOT EXISTS availability_share_links",
      "id uuid PRIMARY KEY DEFAULT gen_random_uuid()",
      "interpreter_id uuid NOT NULL REFERENCES interpreters(id) ON DELETE CASCADE",
      "label varchar(60) NOT NULL CHECK (length(btrim(label)) > 0)",
      "token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$')",
      "created_at timestamptz NOT NULL DEFAULT now()",
      "expires_at timestamptz NOT NULL",
      "revoked_at timestamptz",
      "last_viewed_at timestamptz",
      "window_started_at timestamptz",
      "window_count integer NOT NULL DEFAULT 0 CHECK (window_count >= 0)",
      "CHECK (expires_at > created_at)",
      "CREATE INDEX IF NOT EXISTS availability_share_links_interpreter_idx ON availability_share_links (interpreter_id, created_at)",
    ]) assert.ok(sql.includes(part), part);
  });
  it("is additive and safe to run twice", () => {
    assert.ok(!/\b(ALTER|DROP|UPDATE|INSERT|TRUNCATE)\b/i.test(statements().replace(/ON DELETE CASCADE/g, "")));
    assert.equal((statements().match(/\bCREATE\b/g) ?? []).length, (statements().match(/IF NOT EXISTS/g) ?? []).length);
  });
  it("the table is described to the app with the same columns", async () => {
    const { availabilityShareLinks } = await import("@/db/availabilityShareSchema");
    assert.equal(getTableName(availabilityShareLinks), "availability_share_links");
    assert.deepEqual(Object.values(getTableColumns(availabilityShareLinks)).map((c) => c.name).sort(), [
      "created_at", "expires_at", "id", "interpreter_id", "label", "last_viewed_at", "revoked_at", "token_hash", "window_count", "window_started_at",
    ]);
  });
});

describe("what a new link may say", () => {
  const load = () => import("@/lib/validation/availabilityShare");
  const firstError = (result: { success: boolean; error?: { issues: { message: string }[] } }) => result.error?.issues[0]?.message;

  it("has the agreed limits", async () => {
    const v = await load();
    assert.deepEqual([v.MAX_ACTIVE_LINKS, [...v.SHARE_DAYS_OPTIONS], v.DEFAULT_SHARE_DAYS, v.LABEL_MAX], [5, [7, 30, 90], 30, 60]);
  });
  it("trims the label and drops anything extra", async () => {
    const { createShareLinkSchema } = await load();
    assert.deepEqual(createShareLinkSchema.parse({ label: "  Northside school ", days: 7, interpreterId: "x", tokenHash: "y" }), { label: "Northside school", days: 7 });
  });
  it("needs a label of 1 to 60 characters", async () => {
    const { createShareLinkSchema } = await load();
    for (const label of ["", "   ", undefined, 5]) assert.equal(firstError(createShareLinkSchema.safeParse({ label, days: 30 })), "Give the link a label.", String(label));
    assert.equal(firstError(createShareLinkSchema.safeParse({ label: "x".repeat(61), days: 30 })), "Keep the label to 60 characters.");
    assert.equal(createShareLinkSchema.safeParse({ label: "x".repeat(60), days: 30 }).success, true);
  });
  it("offers only 7, 30 or 90 days", async () => {
    const { createShareLinkSchema } = await load();
    for (const days of [14, 0, 91, "30", undefined]) assert.equal(firstError(createShareLinkSchema.safeParse({ label: "a", days })), "Choose 7, 30 or 90 days.", String(days));
    for (const days of [7, 30, 90]) assert.equal(createShareLinkSchema.safeParse({ label: "a", days }).success, true);
  });
  it("revokes only by a link id", async () => {
    const { revokeShareLinkSchema } = await load();
    assert.equal(revokeShareLinkSchema.safeParse({ linkId: "6908c616-3ea4-477d-ad5c-b0b0cdf643b3" }).success, true);
    for (const linkId of ["", "1", undefined]) assert.equal(revokeShareLinkSchema.safeParse({ linkId }).success, false);
  });
});
