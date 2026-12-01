/**
 * What the seed script (scripts/seed-join-code.ts) does with the agency's join code at cutover. Pure, so the decision is tested without a
 * database: it never replaces a code staff already made unless told to, and running it again changes nothing.
 */

/** A code this close to running out is renewed rather than left. */
export const RENEW_WITHIN_DAYS = 30;

export interface ActiveCode {
  codeHash: string;
  expiresAt: Date;
}

export type SeedAction = "insert" | "keep" | "renew" | "replace" | "refuse";

export function planSeed(active: ActiveCode | null, hash: string, now: Date, replace: boolean): SeedAction {
  if (!active) return "insert";
  if (active.codeHash !== hash) return replace ? "replace" : "refuse";
  return active.expiresAt.getTime() - now.getTime() > RENEW_WITHIN_DAYS * 86_400_000 ? "keep" : "renew";
}
