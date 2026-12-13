import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Migration 0024 is additive and idempotent, makes only its three tables, refuses every change to versions and signatures, and the schema names every column. */

const read = (...parts: string[]): string => readFileSync(join(process.cwd(), ...parts), "utf8").replace(/\r\n/g, "\n");
const sql = read("src", "db", "migrations", "manual", "0024_confidentiality_forms.sql");
const schema = read("src", "db", "confidentialitySchema.ts");
const body = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

const COLUMNS = [
  "id", "agency_id", "title", "body", "text_sha256", "effect", "effective_period", "published_by", "published_by_name", "published_at",
  "interpreter_id", "form_version_id", "period_key", "typed_name", "agreed_at", "ip_address", "user_agent", "sent_at",
];

describe("0024_confidentiality_forms.sql", () => {
  it("is additive and safe to run twice", () => {
    assert.equal(/\bDROP\s+TABLE\b/i.test(body), false);
    assert.equal(/\bALTER\s+TABLE\b/i.test(body), false);
    assert.equal(/CREATE TABLE(?! IF NOT EXISTS)/.test(body), false);
    assert.equal(/CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)/.test(body), false);
    assert.match(body, /CREATE OR REPLACE FUNCTION refuse_confidentiality_change\(\)/);
    assert.equal((body.match(/IF NOT EXISTS \(SELECT 1 FROM pg_trigger WHERE tgname = '/g) ?? []).length, 2);
  });
  it("makes only its three tables and says production waits for the owner", () => {
    const made = Array.from(body.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g), (m) => m[1]).sort();
    assert.deepEqual(made, ["confidentiality_form_signatures", "confidentiality_form_versions", "confidentiality_reminders"]);
    assert.match(sql, /only when the owner asks/);
  });
  it("refuses every update and delete of a version or a signature", () => {
    assert.equal((body.match(/BEFORE UPDATE OR DELETE ON (confidentiality_form_versions|confidentiality_form_signatures)/g) ?? []).length, 2);
    assert.equal(/BEFORE UPDATE OR DELETE ON confidentiality_reminders/.test(body), false, "a reminder claim is released by deleting it");
  });
  it("one signature per interpreter, period and version; signatures never vanish with the interpreter", () => {
    assert.match(body, /UNIQUE \(interpreter_id, period_key, form_version_id\)/);
    const sigs = body.slice(body.indexOf("CREATE TABLE IF NOT EXISTS confidentiality_form_signatures"));
    const sigTable = sigs.slice(0, sigs.indexOf(");"));
    assert.match(sigTable, /interpreter_id uuid NOT NULL REFERENCES interpreters\(id\),/);
    assert.equal(/ON DELETE CASCADE/.test(sigTable), false);
  });
  it("the publisher is a plain id, not a foreign key: deleting a staff login must not need to change a locked version (review fix)", () => {
    const versions = body.slice(body.indexOf("CREATE TABLE IF NOT EXISTS confidentiality_form_versions"));
    const table = versions.slice(0, versions.indexOf(");"));
    assert.match(table, /published_by uuid,/);
    assert.equal(/REFERENCES users/.test(table), false);
    assert.equal(/publishedBy: uuid\("published_by"\)\.references/.test(schema), false);
  });
  it("checks the period, the hash, the effect and the names", () => {
    assert.ok((body.match(/~ '\^\[0-9\]\{4\}-H\[12\]\$'/g) ?? []).length >= 3, "period keys");
    assert.ok((body.match(/~ '\^\[0-9a-f\]\{64\}\$'/g) ?? []).length >= 2, "hashes");
    assert.match(body, /CHECK \(effect IN \('next_cycle', 'immediate'\)\)/);
    assert.match(body, /CHECK \(length\(btrim\(typed_name\)\) >= 2\)/);
  });
  it("names every column in the SQL and in the Drizzle schema", () => {
    for (const c of COLUMNS) {
      assert.ok(body.includes(c), `${c} in the SQL`);
      assert.ok(schema.includes(`"${c}"`), `${c} in the schema`);
    }
    for (const t of ["confidentialityFormVersions", "confidentialityFormSignatures", "confidentialityReminders"]) assert.ok(schema.includes(t), t);
  });
});
