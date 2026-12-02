import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Migration 0021 is additive and idempotent, makes only its two tables, and the Drizzle schema names every column it makes. */

const root = process.cwd();
const read = (...parts: string[]): string => readFileSync(join(root, ...parts), "utf8").replace(/\r\n/g, "\n");
const sql = read("src", "db", "migrations", "manual", "0021_interpreter_subscriptions.sql");
const schema = read("src", "db", "subscriptionSchema.ts");
const script = read("scripts", "apply-migration.mjs");
const code = (text: string): string => text.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

const COLUMNS = [
  "interpreter_id", "stripe_customer_id", "stripe_subscription_id", "stripe_status", "current_period_end", "cancel_at_period_end",
  "past_due_since", "stripe_event_at", "created_at", "updated_at", "event_id", "received_at",
];

describe("0021_interpreter_subscriptions.sql", () => {
  it("is idempotent and additive", () => {
    const body = code(sql);
    assert.ok(/CREATE TABLE IF NOT EXISTS interpreter_subscriptions/.test(body));
    assert.ok(/CREATE TABLE IF NOT EXISTS stripe_events/.test(body));
    assert.equal(/\bDROP\b/i.test(body), false);
    assert.equal(/\bALTER TABLE\b/i.test(body), false);
  });
  it("makes only its two tables", () => {
    const made = Array.from(code(sql).matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g), (m) => m[1]).sort();
    assert.deepEqual(made, ["interpreter_subscriptions", "stripe_events"]);
  });
  it("cascades from interpreters and keeps customer and subscription ids unique", () => {
    assert.ok(/interpreter_id uuid PRIMARY KEY REFERENCES interpreters\(id\) ON DELETE CASCADE/.test(sql));
    assert.ok(/stripe_customer_id text NOT NULL UNIQUE/.test(sql));
    assert.ok(/stripe_subscription_id text UNIQUE/.test(sql));
    assert.ok(/stripe_status text NOT NULL DEFAULT 'none'/.test(sql));
    assert.ok(/event_id text PRIMARY KEY/.test(sql));
  });
  it("names every column in the SQL and in the Drizzle schema", () => {
    for (const c of COLUMNS) {
      assert.ok(sql.includes(c), `${c} in the SQL`);
      assert.ok(schema.includes(`"${c}"`), `${c} in the schema`);
    }
    assert.ok(schema.includes("interpreterSubscriptions") && schema.includes("stripeEvents") && schema.includes("SelectInterpreterSubscription"));
  });
});

describe("scripts/apply-migration.mjs", () => {
  it("refuses a write without --yes and checks the database name", () => {
    assert.ok(/--yes/.test(script));
    assert.ok(/process\.exit\(2\)/.test(script));
    assert.ok(/current_database\(\)/.test(script));
    assert.ok(/lock_timeout/.test(script));
  });
});
