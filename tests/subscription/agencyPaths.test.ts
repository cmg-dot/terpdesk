import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { install, reset, state } from "../availability/harness";

/** Interpreter Pro never reaches agency work: those paths do not import it, and a lapsed interpreter's personal jobs still block time. */

const root = process.cwd();
const source = (path: string): string => readFileSync(join(root, path), "utf8");
const uses = (path: string): boolean => /@\/lib\/subscription|@\/app\/actions\/subscription/.test(source(path));

const NEVER = [
  "src/lib/availability/conflict.ts", "src/lib/availability/batchFit.ts", "src/lib/availability/personalJobConflict.ts",
  "src/lib/availability/personalJobBlocks.ts", "src/app/actions/availabilityView.ts",
  "src/app/actions/respondToOffer.ts", "src/app/actions/submitInterpreterHours.ts", "src/app/actions/submitTimesheet.ts",
  "src/app/actions/getInterpreterMileage.ts", "src/app/api/offers/response/route.ts",
  "src/app/api/my-work/export/route.ts", "src/app/api/my-work/expenses/export/route.ts", "src/app/api/glossary/export/route.ts", "src/app/api/profile/ceu/export/route.ts",
];
const GATED = ["personalJobs", "expenses", "glossary", "ceu", "calendarFeed", "availabilityShare"].map((n) => `src/app/actions/${n}.ts`);

describe("what Interpreter Pro must never touch", () => {
  for (const path of NEVER) it(`${path} does not use the subscription code`, () => assert.equal(uses(path), false));
  for (const path of GATED) it(`${path} does`, () => assert.equal(uses(path), true));
});

describe("a lapsed interpreter's personal jobs still count as busy time", () => {
  before(install);
  after(() => reset());
  it("the conflict reads report the overlap whatever the subscription says", async () => {
    reset();
    process.env.PRO_ROLLOUT_AT = "2025-01-01T00:00:00Z";
    process.env.STRIPE_SECRET_KEY = "sk_test_x";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
    process.env.STRIPE_PRICE_ID = "price_x";
    state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }];
    state.rows.interpreter_personal_jobs = [{ id: "job-1", interpreterId: "me" }];
    try {
      const { hasPersonalJobConflict, interpretersWithPersonalJob } = await import("@/lib/availability/personalJobConflict");
      const start = new Date("2099-01-05T17:00:00Z");
      const end = new Date("2099-01-05T18:00:00Z");
      assert.equal(await hasPersonalJobConflict(["me"], start, end), true);
      assert.equal((await interpretersWithPersonalJob(["me"], start, end)).size, 1);
    } finally {
      for (const k of ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"]) delete process.env[k];
    }
  });
});
