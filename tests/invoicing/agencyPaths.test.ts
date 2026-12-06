import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** Personal invoicing never reaches agency work, and agency billing never reaches it: agency code does not import it, and it uses only the whole-cent helpers of billing. */

const root = process.cwd();
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
const rel = (file: string): string => relative(root, file).replace(/\\/g, "/");
const text = (file: string): string => readFileSync(file, "utf8");
const USES_INVOICING = /@\/lib\/invoicing|@\/db\/invoicingSchema|@\/app\/actions\/(?:invoices|invoicePayers|invoiceSettings)|@\/components\/invoices|@\/hooks\/useInvoiceActions|@\/hooks\/useDraftBuilder/;

const AGENCY_DIRS = [
  "src/app/(dashboard)", "src/lib/billing", "src/components/billing", "src/app/api/billing", "src/app/api/intake", "src/app/api/verification-pdf", "src/lib/verificationPdf",
  "src/components/requests", "src/components/features", "src/components/interpreters",
];
const AGENCY_FILES = [
  "src/lib/availability/conflict.ts", "src/lib/availability/batchFit.ts", "src/lib/availability/personalJobConflict.ts", "src/lib/availability/personalJobBlocks.ts",
  "src/app/actions/respondToOffer.ts", "src/app/actions/submitInterpreterHours.ts", "src/app/actions/submitTimesheet.ts", "src/app/actions/agencyConnections.ts",
];

describe("agency code does not use invoicing", () => {
  for (const dir of AGENCY_DIRS) {
    it(`${dir}`, () => {
      const offenders = walk(join(root, dir)).filter((f) => USES_INVOICING.test(text(f))).map(rel);
      assert.deepEqual(offenders, []);
    });
  }
  for (const file of AGENCY_FILES) it(`${file}`, () => assert.equal(USES_INVOICING.test(text(join(root, file))), false));
  it("and every agency server action is clear too", () => {
    const offenders = walk(join(root, "src/app/actions")).filter((f) => !/invoice/i.test(f) && /personalJobs\.ts$/.test(f) === false && USES_INVOICING.test(text(f))).map(rel);
    assert.deepEqual(offenders, [], "only the personal-job lock may import invoicing, and it is not an agency action");
  });
});

describe("invoicing uses billing only for money", () => {
  it("no invoicing file imports anything from src/lib/billing except money", () => {
    const files = [...walk(join(root, "src/lib/invoicing")), ...walk(join(root, "src/components/invoices")), ...walk(join(root, "src/app/actions")).filter((f) => /invoice/i.test(f))];
    const bad: string[] = [];
    for (const f of files) for (const m of Array.from(text(f).matchAll(/from "@\/lib\/billing\/([\w/]+)"/g))) if (m[1] !== "money") bad.push(`${rel(f)} imports billing/${m[1]}`);
    assert.deepEqual(bad, []);
  });
  it("invoicing does not read the agency-set rates or any agency table", () => {
    const files = [...walk(join(root, "src/lib/invoicing")), ...walk(join(root, "src/app/actions")).filter((f) => /invoice/i.test(f))];
    for (const f of files) {
      const src = text(f);
      for (const word of ["stateRate", "nonStateRate", "kingCountyRate", "agencyBillingSettings", "agencyInterpreterBilling", "agencyPayPeriods", "agencyInterpreters"]) assert.equal(src.includes(word), false, `${rel(f)} mentions ${word}`);
    }
  });
});
