import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/**
 * The job reminder reads `offers.updated_at` as the moment a booking was made (owner, 2026-12-14). That holds because every write to an offer
 * either makes it accepted (the accept paths, a direct assignment, an import, a verification) or moves it away from accepted (withdrawn,
 * cancelled, returned, expired), which takes it out of the reminder's query. A new writer fails this test: check that it never touches an
 * accepted offer's updated_at while leaving it accepted (that would read as a fresh, last-minute booking and skip the reminder), then add it here.
 */

const ALLOWED = [
  "src/app/actions/createOffer.ts",
  "src/app/actions/getInterpreterOffers.ts",
  "src/app/actions/removeBooking.ts",
  "src/app/actions/respondToOffer.ts",
  "src/app/actions/updateOfferStatus.ts",
  "src/app/api/offers/response/route.ts",
  "src/db/seed-future-offer.ts",
  "src/db/seed-offer.ts",
  "src/lib/cancelJob.ts",
  "src/lib/directAssignment.ts",
  "src/lib/giveBack.ts",
  "src/lib/jobImport/persist.ts",
  "src/lib/offerExpiryAlert.ts",
  // Restore job: a booking it brings back is booked again at the restore (its original booked time was overwritten by the cancel).
  "src/lib/restoreJob.ts",
  "src/lib/verificationAssignment.ts",
  "src/lib/voidJob.ts",
];

const WRITES_OFFERS = /\b(?:update|insert|delete)\(\s*offers\s*\)|\b(?:UPDATE|INSERT\s+INTO|DELETE\s+FROM)\s+"?offers"?\b/i;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "migrations" ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) ? [path] : [];
  });
}

describe("who writes the offers table", () => {
  it("only the reviewed files (offers.updated_at stays the booked time for an accepted offer)", () => {
    const root = process.cwd();
    const writers = sourceFiles(join(root, "src"))
      .filter((path) => WRITES_OFFERS.test(readFileSync(path, "utf8")))
      .map((path) => relative(root, path).split("\\").join("/"))
      .sort();
    assert.deepEqual(writers, ALLOWED);
  });
});
