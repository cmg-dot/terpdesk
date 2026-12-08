import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** A personal job's sign-off is private to the interpreter: no agency page, action, route or library can reach the code that reads it. */

const root = process.cwd();
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
const rel = (file: string): string => relative(root, file).replace(/\\/g, "/");
const USES_SIGNOFFS = /@\/lib\/signoffs|@\/db\/signoffSchema|@\/app\/actions\/jobSignoff|@\/components\/myWork\/SignoffSheet|api\/my-work\/signoffs/;

/** Everything that may read sign-offs: the sign-off code itself, My work, and the interpreter's own invoices. */
const ALLOWED = [
  /^src\/lib\/signoffs\//, /^src\/lib\/validation\/signoff\.ts$/, /^src\/db\/signoffSchema\.ts$/, /^src\/app\/actions\/jobSignoff\.ts$/, /^src\/app\/actions\/personalJobs\.ts$/, /^src\/app\/actions\/invoices\.ts$/,
  /^src\/app\/api\/my-work\//, /^src\/components\/myWork\//, /^src\/components\/invoices\//, /^src\/lib\/invoicing\//, /^src\/lib\/myWorkData\.ts$/,
];

describe("sign-offs stay with the interpreter", () => {
  it("only the interpreter's own My work, invoices and sign-off code import them", () => {
    const offenders = walk(join(root, "src")).map(rel).filter((f) => USES_SIGNOFFS.test(readFileSync(join(root, f), "utf8")) && !ALLOWED.some((a) => a.test(f)));
    assert.deepEqual(offenders, []);
  });
  it("no agency area is on the allowed list", () => {
    for (const agency of ["src/app/(dashboard)/x.tsx", "src/lib/billing/x.ts", "src/lib/verificationPdf/x.ts", "src/components/features/x.tsx", "src/components/requests/x.tsx", "src/app/api/verification-pdf/x.ts"]) {
      assert.ok(!ALLOWED.some((a) => a.test(agency)), agency);
    }
  });
});
