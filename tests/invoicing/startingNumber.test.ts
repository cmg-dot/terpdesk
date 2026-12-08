import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, interpreter, renderWhere, reset, state } from "../availability/harness";
import { ME } from "./fixtures";
import { parseSettings } from "@/lib/validation/invoicing";

(globalThis as { React?: typeof React }).React = React;

/** Someone moving from their own spreadsheet picks their first invoice number; once any invoice has a number it is fixed for good. */

type Save = (input: Record<string, string>) => Promise<{ success: boolean; error?: string; fieldErrors?: Record<string, string> }>;
let save: Save;

before(async () => {
  await install();
  const { db } = await import("@/db");
  (db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).transaction = async (fn) => fn(db);
  save = (await import("@/app/actions/invoiceSettings")).saveInvoiceSettings as unknown as Save;
});
beforeEach(() => {
  reset();
  state.session = interpreter(ME);
});

const SETTINGS = "interpreter_invoice_settings";
const INVOICES = "interpreter_invoices";
const form = { businessName: "Jo Terp ASL", address: "9 Oak Ave", contact: "", paymentInstructions: "" };
const inserted = () => state.inserted.filter((i) => i.table === SETTINGS).map((i) => i.values as Record<string, unknown>);
const counterWrites = () => state.updated.filter((u) => u.table === SETTINGS).map((u) => u.set as Record<string, unknown>);
const REFUSED = "You've already sent an invoice, so the starting number can't change. Reload the page.";

describe("what can be typed", () => {
  const number = (startingNumber?: string) => {
    const r = parseSettings({ ...form, startingNumber });
    return r.ok ? r.data.startingNumber : r.fieldErrors.startingNumber;
  };
  it("is blank (leave it alone) or a whole number from 1 to 999999", () => {
    assert.equal(number(undefined), null);
    assert.equal(number("  "), null);
    assert.equal(number("47"), 47);
    assert.equal(number("999999"), 999999);
    for (const bad of ["0", "-1", "4.5", "INV-47", "1000000"]) assert.equal(number(bad), "Enter a whole number from 1 to 999999.", bad);
  });
});

describe("saving it", () => {
  it("sets the counter before the first invoice is sent", async () => {
    state.rows[INVOICES] = [];
    assert.deepEqual(await save({ ...form, startingNumber: "47" }), { success: true });
    assert.deepEqual(counterWrites(), [{ nextNumber: 47 }]);
    // The details are written (and the row locked) before the check, so a send taking a number cannot slip in between.
    assert.ok(state.ops.indexOf(`insert:${SETTINGS}`) < state.ops.indexOf(`select:${INVOICES}`));
    const where = state.wheres.find((w) => w.table === INVOICES);
    assert.ok(where);
    const rendered = await renderWhere(where.condition);
    assert.match(rendered.sql, /"number" is not null/);
    assert.ok(rendered.params.includes(ME));
  });
  it("never touches the counter when no number is sent", async () => {
    assert.deepEqual(await save(form), { success: true });
    assert.deepEqual(counterWrites(), []);
    assert.ok(!("nextNumber" in inserted()[0]));
  });
  it("is refused once any invoice has a number, with the reason on the field, and the counter is left alone", async () => {
    state.rows[INVOICES] = [{ id: "i-1" }];
    const r = await save({ ...form, startingNumber: "1" });
    assert.deepEqual([r.success, r.fieldErrors?.startingNumber], [false, REFUSED]);
    assert.deepEqual(counterWrites(), []);
    assert.equal(state.inserted.filter((i) => i.table === "audit_logs").length, 0);
  });
  it("rolls the whole save back on refusal (the refusal is thrown out of the transaction)", () => {
    const src = readFileSync(join(process.cwd(), "src", "app", "actions", "invoiceSettings.ts"), "utf8");
    assert.match(src, /db\.transaction\(/);
    assert.match(src, /throw new NumberingStarted\(\)/);
  });
});

describe("the business details form", () => {
  const draw = async (numberingStarted: boolean, nextNumber: number) => {
    const { BusinessDetailsForm } = await import("@/components/invoices/BusinessDetailsForm");
    return renderToStaticMarkup(React.createElement(BusinessDetailsForm, { initial: form, nextNumber, numberingStarted, onSaved: () => undefined }));
  };
  it("offers the starting number, with the INV- prefix, until the first invoice is sent", async () => {
    const html = await draw(false, 1);
    assert.match(html, /<label[^>]*for="biz-startingNumber"[^>]*>Starting invoice number<\/label>/);
    assert.match(html, /<input[^>]*id="biz-startingNumber"[^>]*value="1"|<input[^>]*value="1"[^>]*id="biz-startingNumber"/);
    assert.ok(html.includes("INV-"));
  });
  it("shows the next number, fixed, after that", async () => {
    const html = await draw(true, 8);
    assert.ok(!html.includes('id="biz-startingNumber"'));
    assert.match(html, /Next invoice number: INV-0008\./);
    assert.match(html, /can&#x27;t be changed after your first invoice is sent/);
  });
  it("sends a starting number only when the person changed it, so an old tab can still save an address", () => {
    const src = readFileSync(join(process.cwd(), "src", "components", "invoices", "BusinessDetailsForm.tsx"), "utf8");
    assert.match(src, /start !== String\(nextNumber\) \? \{ \.\.\.values, startingNumber: start \} : values/);
  });
});
