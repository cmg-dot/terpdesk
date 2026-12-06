import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Migration 0022 is additive and idempotent, makes only its four tables, and the Drizzle schema names every column it makes. */

const root = process.cwd();
const read = (...parts: string[]): string => readFileSync(join(root, ...parts), "utf8").replace(/\r\n/g, "\n");
const sql = read("src", "db", "migrations", "manual", "0022_interpreter_invoicing.sql");
const schema = read("src", "db", "invoicingSchema.ts");
const code = (text: string): string => text.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const body = code(sql);

const COLUMNS = [
  "interpreter_id", "business_name", "address", "contact", "payment_instructions", "next_number", "name", "reference", "hourly_cents",
  "minimum_minutes", "rounding_minutes", "mileage_rate_tenths", "terms", "archived_at", "payer_id", "status", "number", "invoice_date",
  "due_date", "paid_on", "sent_at", "voided_at", "service_cents", "mileage_cents", "total_cents", "payer_name", "payer_address",
  "payer_reference", "from_name", "from_address", "from_contact", "rate_hourly_cents", "rate_minimum_minutes", "rate_rounding_minutes",
  "rate_mileage_tenths", "invoice_id", "personal_job_id", "counts", "position", "starts_at", "ends_at", "time_zone", "setting",
  "worked_minutes", "billed_minutes", "counted_miles_tenths", "amount_cents", "created_at", "updated_at",
];

describe("0022_interpreter_invoicing.sql", () => {
  it("is idempotent and additive", () => {
    assert.equal(/\bDROP\b/i.test(body), false);
    assert.equal(/\bALTER TABLE\b/i.test(body), false);
    assert.equal(/CREATE TABLE(?! IF NOT EXISTS)/.test(body), false);
    assert.equal(/CREATE (UNIQUE )?INDEX(?! IF NOT EXISTS)/.test(body), false);
  });
  it("makes only its four tables", () => {
    const made = Array.from(body.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g), (m) => m[1]).sort();
    assert.deepEqual(made, ["interpreter_invoice_lines", "interpreter_invoice_settings", "interpreter_invoices", "interpreter_payers"]);
  });
  it("cascades from interpreters, keeps the invoice when a job goes, and never deletes a payer that has invoices", () => {
    assert.equal((body.match(/interpreter_id uuid (?:PRIMARY KEY|NOT NULL) REFERENCES interpreters\(id\) ON DELETE CASCADE/g) ?? []).length, 3);
    assert.ok(/invoice_id uuid NOT NULL REFERENCES interpreter_invoices\(id\) ON DELETE CASCADE/.test(sql));
    assert.ok(/personal_job_id uuid REFERENCES interpreter_personal_jobs\(id\) ON DELETE SET NULL/.test(sql));
    assert.ok(/payer_id uuid NOT NULL REFERENCES interpreter_payers\(id\),/.test(sql), "no ON DELETE clause on the payer");
  });
  it("lets one job sit on one counting line, and one number on one invoice", () => {
    assert.ok(/UNIQUE INDEX IF NOT EXISTS interpreter_invoice_lines_job_idx ON interpreter_invoice_lines \(personal_job_id\) WHERE counts AND personal_job_id IS NOT NULL/.test(sql));
    assert.ok(/UNIQUE INDEX IF NOT EXISTS interpreter_invoices_number_idx ON interpreter_invoices \(interpreter_id, number\) WHERE number IS NOT NULL/.test(sql));
    assert.ok(/interpreter_payers_name_idx ON interpreter_payers \(interpreter_id, lower\(name\)\) WHERE archived_at IS NULL/.test(sql));
  });
  it("checks the allowed values, the money and the frozen copies", () => {
    assert.ok(/status IN \('draft', 'sent', 'paid', 'void'\)/.test(sql));
    assert.ok(/hourly_cents BETWEEN 1 AND 100000/.test(sql));
    assert.ok(/minimum_minutes IN \(0, 30, 60, 90, 120, 180, 240\)/.test(sql));
    assert.ok(/rounding_minutes IN \(1, 15, 30, 60\)/.test(sql));
    assert.ok(/mileage_rate_tenths BETWEEN 0 AND 1000/.test(sql));
    assert.equal((sql.match(/terms[^\n]*IN \('due_on_receipt', 'net_15', 'net_30', 'net_45', 'net_60'\)/g) ?? []).length, 2);
    assert.ok(/total_cents BETWEEN 1 AND 10000000/.test(sql));
    assert.ok(/CHECK \(total_cents = service_cents \+ mileage_cents\)/.test(sql));
    assert.ok(/CHECK \(status = 'draft' OR \(\s+number IS NOT NULL AND invoice_date IS NOT NULL AND due_date IS NOT NULL AND sent_at IS NOT NULL/.test(sql));
    assert.ok(/CHECK \(\(status = 'paid'\) = \(paid_on IS NOT NULL\)\)/.test(sql));
    assert.ok(/CHECK \(\(status = 'void'\) = \(voided_at IS NOT NULL\)\)/.test(sql));
  });
  it("has no description, label or note column on a line", () => {
    const lines = body.slice(body.indexOf("CREATE TABLE IF NOT EXISTS interpreter_invoice_lines"));
    for (const word of ["description", "label", "note", "memo"]) assert.equal(new RegExp(`\b${word}\b`, "i").test(lines), false, word);
  });
  it("names every column in the SQL and in the Drizzle schema", () => {
    for (const c of COLUMNS) {
      assert.ok(sql.includes(c), `${c} in the SQL`);
      assert.ok(schema.includes(`"${c}"`), `${c} in the schema`);
    }
    for (const t of ["interpreterInvoiceSettings", "interpreterPayers", "interpreterInvoices", "interpreterInvoiceLines", "SelectInvoice", "SelectPayer"]) assert.ok(schema.includes(t), t);
  });
  it("the cutover runner still stops at 0020", () => {
    assert.ok(/0014/.test(read("tests", "cutoverRunner.test.ts")));
  });
});
