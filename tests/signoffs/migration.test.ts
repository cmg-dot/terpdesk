import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Migration 0023 is additive and idempotent, makes only its two tables, refuses every update, and the Drizzle schema names every column. */

const read = (...parts: string[]): string => readFileSync(join(process.cwd(), ...parts), "utf8").replace(/\r\n/g, "\n");
const sql = read("src", "db", "migrations", "manual", "0023_personal_job_signoffs.sql");
const schema = read("src", "db", "signoffSchema.ts");
const body = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

const COLUMNS = [
  "id", "interpreter_id", "personal_job_id", "signer_name", "signer_png", "interpreter_name", "interpreter_png", "signed_at",
  "starts_at", "ends_at", "break_minutes", "time_zone", "setting", "line_id",
];

describe("0023_personal_job_signoffs.sql", () => {
  it("is additive and safe to run twice", () => {
    assert.equal(/\bDROP\s+TABLE\b/i.test(body), false);
    assert.equal(/\bALTER\s+TABLE\b/i.test(body), false);
    assert.equal(/CREATE TABLE(?! IF NOT EXISTS)/.test(body), false);
    assert.equal(/CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)/.test(body), false);
    assert.match(body, /CREATE OR REPLACE FUNCTION refuse_signoff_update\(\)/);
    // A trigger is made only when it is not there yet.
    assert.equal((body.match(/IF NOT EXISTS \(SELECT 1 FROM pg_trigger WHERE tgname = '/g) ?? []).length, 2);
    assert.equal((body.match(/BEFORE UPDATE ON (interpreter_job_signoffs|interpreter_invoice_line_signoffs)/g) ?? []).length, 2);
  });
  it("makes only its two tables and says it runs after 0022, with 0021 and 0022 at the Pro cutover", () => {
    const made = Array.from(body.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g), (m) => m[1]).sort();
    assert.deepEqual(made, ["interpreter_invoice_line_signoffs", "interpreter_job_signoffs"]);
    assert.match(sql, /AFTER 0022/);
    assert.match(sql, /Interpreter Pro cutover/);
  });
  it("holds one sign-off per job, gone with the job or the interpreter; a frozen copy goes only with its invoice line", () => {
    assert.match(sql, /interpreter_id uuid NOT NULL REFERENCES interpreters\(id\) ON DELETE CASCADE/);
    assert.match(sql, /personal_job_id uuid NOT NULL UNIQUE REFERENCES interpreter_personal_jobs\(id\) ON DELETE CASCADE/);
    assert.match(sql, /line_id uuid PRIMARY KEY REFERENCES interpreter_invoice_lines\(id\) ON DELETE CASCADE/);
    const frozen = body.slice(body.indexOf("CREATE TABLE IF NOT EXISTS interpreter_invoice_line_signoffs"));
    assert.equal(/personal_job_id/.test(frozen.slice(0, frozen.indexOf(");"))), false, "the frozen copy never points at a job");
  });
  it("checks the names and the size of the pictures", () => {
    assert.equal((sql.match(/CHECK \(length\(btrim\(signer_name\)\) >= 2\)/g) ?? []).length, 2);
    assert.equal((sql.match(/CHECK \(length\((signer|interpreter)_png\) BETWEEN 88 AND 400000\)/g) ?? []).length, 4);
  });
  it("has no label or note column", () => {
    for (const word of ["label", "note", "description"]) assert.equal(new RegExp(`\\b${word}\\b`, "i").test(body), false, word);
  });
  it("names every column in the SQL and in the Drizzle schema", () => {
    for (const c of COLUMNS) {
      assert.ok(body.includes(c), `${c} in the SQL`);
      assert.ok(schema.includes(`"${c}"`), `${c} in the schema`);
    }
    for (const t of ["interpreterJobSignoffs", "interpreterInvoiceLineSignoffs"]) assert.ok(schema.includes(t), t);
  });
});
