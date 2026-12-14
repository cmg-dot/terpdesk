import { eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreterSubscriptions } from "@/db/subscriptionSchema";
import type { SelectInterpreterSubscription } from "@/db/subscriptionSchema";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import type { EntitlementFacts } from "@/lib/subscription/entitlement";

/** The one subscription row for an interpreter, or null (also null on a database without migration 0021). */
export async function findSubscription(interpreterId: string): Promise<SelectInterpreterSubscription | null> {
  try {
    const [row] = await db.select().from(interpreterSubscriptions).where(eq(interpreterSubscriptions.interpreterId, interpreterId)).limit(1);
    return row ?? null;
  } catch (err) {
    if (isMissingTable(err)) return null;
    throw err;
  }
}

/**
 * The one fact the rule needs: the interpreter's Stripe row, if any. Any failure, including a database without the subscriptions table
 * (migration 0021 not applied), is thrown to the caller, which fails open: until the table exists nobody can pay, so nobody may be locked out.
 */
export async function readEntitlementFacts(interpreterId: string): Promise<EntitlementFacts> {
  const [row] = await db.select().from(interpreterSubscriptions).where(eq(interpreterSubscriptions.interpreterId, interpreterId)).limit(1);
  return {
    subscription: row
      ? { stripeStatus: row.stripeStatus, currentPeriodEnd: row.currentPeriodEnd, cancelAtPeriodEnd: row.cancelAtPeriodEnd, pastDueSince: row.pastDueSince }
      : null,
  };
}
