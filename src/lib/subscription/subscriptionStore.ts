import { and, eq, isNull, lte, or } from "drizzle-orm";
import { db } from "@/db";
import { interpreterSubscriptions, stripeEvents } from "@/db/subscriptionSchema";
import type { SelectInterpreterSubscription } from "@/db/subscriptionSchema";

/** What a write needs: the database itself, or the transaction a webhook runs in. */
export type Exec = Pick<typeof db, "select" | "insert" | "update">;

/** Remembers the Stripe customer made for an interpreter. A second call for the same interpreter changes nothing. */
export async function saveCustomer(interpreterId: string, customerId: string): Promise<void> {
  await db.insert(interpreterSubscriptions).values({ interpreterId, stripeCustomerId: customerId }).onConflictDoNothing();
}

/**
 * Labels an applied event with its type for the platform panel's System health tab. Best effort and outside the webhook's transaction:
 * a database without the 0025 column, or any other failure, changes nothing about the event itself.
 */
export async function noteEventType(eventId: string, type: string): Promise<void> {
  try {
    await db.update(stripeEvents).set({ eventType: type }).where(eq(stripeEvents.eventId, eventId));
  } catch {
    // The column is not there yet (0025 not applied), or the database blinked: the label is only for display.
  }
}

/** True when this event id is new (and is now recorded); false when it was already applied. */
export async function claimEvent(exec: Exec, eventId: string): Promise<boolean> {
  const rows = await exec.insert(stripeEvents).values({ eventId }).onConflictDoNothing().returning({ eventId: stripeEvents.eventId });
  return rows.length > 0;
}

export async function findByCustomer(exec: Exec, customerId: string): Promise<SelectInterpreterSubscription | null> {
  const [row] = await exec.select().from(interpreterSubscriptions).where(eq(interpreterSubscriptions.stripeCustomerId, customerId)).limit(1);
  return row ?? null;
}

export interface SubscriptionChange {
  stripeSubscriptionId: string;
  stripeStatus: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: Date | null;
  stripeEventAt: Date;
}

/**
 * Writes what a subscription event says, unless a newer event has already been applied (the statement itself checks, so two events
 * arriving together cannot both win). True when a row was changed.
 */
export async function applySubscriptionChange(exec: Exec, interpreterId: string, change: SubscriptionChange): Promise<boolean> {
  const rows = await exec
    .update(interpreterSubscriptions)
    .set({ ...change, updatedAt: new Date() })
    .where(and(eq(interpreterSubscriptions.interpreterId, interpreterId), or(isNull(interpreterSubscriptions.stripeEventAt), lte(interpreterSubscriptions.stripeEventAt, change.stripeEventAt))))
    .returning({ interpreterId: interpreterSubscriptions.interpreterId });
  return rows.length > 0;
}

/** Remembers the subscription a completed Checkout made. It never touches the event clock, so it cannot hide a newer event. */
export async function saveSubscriptionId(exec: Exec, interpreterId: string, subscriptionId: string): Promise<boolean> {
  const rows = await exec
    .update(interpreterSubscriptions)
    .set({ stripeSubscriptionId: subscriptionId, updatedAt: new Date() })
    .where(eq(interpreterSubscriptions.interpreterId, interpreterId))
    .returning({ interpreterId: interpreterSubscriptions.interpreterId });
  return rows.length > 0;
}
