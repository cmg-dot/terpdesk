import { db } from "@/db";
import { interpreterSubscriptions } from "@/db/subscriptionSchema";

/** Remembers the Stripe customer made for an interpreter. A second call for the same interpreter changes nothing. */
export async function saveCustomer(interpreterId: string, customerId: string): Promise<void> {
  await db.insert(interpreterSubscriptions).values({ interpreterId, stripeCustomerId: customerId }).onConflictDoNothing();
}
