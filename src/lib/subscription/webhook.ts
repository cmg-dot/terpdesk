import type Stripe from "stripe";
import { z } from "zod";
import { db } from "@/db";
import { applySubscriptionChange, claimEvent, findByCustomer, saveSubscriptionId } from "@/lib/subscription/subscriptionStore";
import type { Exec } from "@/lib/subscription/subscriptionStore";

export type EventOutcome = "applied" | "ignored" | "duplicate";

const uuid = z.string().uuid();
const idOf = (value: string | { id: string } | null | undefined): string | null => (typeof value === "string" ? value : value?.id ?? null);

/** A subscription event: status, paid-through date, cancel flag and the past-due clock, unless a newer event is already in. */
async function applySubscription(exec: Exec, sub: Stripe.Subscription, deleted: boolean, created: number): Promise<EventOutcome> {
  const customerId = idOf(sub.customer);
  if (!customerId) return "ignored";
  const row = await findByCustomer(exec, customerId);
  if (!row || row.stripeCustomerId !== customerId) return "ignored";
  const eventAt = new Date(created * 1000);
  if (row.stripeEventAt && eventAt.getTime() < row.stripeEventAt.getTime()) return "ignored";
  const status = deleted ? "canceled" : sub.status;
  const periodEnd = sub.items?.data?.[0]?.current_period_end;
  const changed = await applySubscriptionChange(exec, row.interpreterId, {
    stripeSubscriptionId: sub.id,
    stripeStatus: status,
    currentPeriodEnd: typeof periodEnd === "number" ? new Date(periodEnd * 1000) : row.currentPeriodEnd,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    pastDueSince: status === "past_due" ? (row.pastDueSince ?? eventAt) : null,
    stripeEventAt: eventAt,
  });
  return changed ? "applied" : "ignored";
}

/** A completed Checkout: remembers the subscription id, for the interpreter whose own stored customer paid. */
async function applyCheckout(exec: Exec, session: Stripe.Checkout.Session): Promise<EventOutcome> {
  const reference = uuid.safeParse(session.client_reference_id);
  const customerId = idOf(session.customer);
  const subscriptionId = idOf(session.subscription);
  if (!reference.success || !customerId || !subscriptionId) return "ignored";
  const row = await findByCustomer(exec, customerId);
  if (!row || row.stripeCustomerId !== customerId || row.interpreterId !== reference.data) return "ignored";
  return (await saveSubscriptionId(exec, row.interpreterId, subscriptionId)) ? "applied" : "ignored";
}

async function applyEvent(exec: Exec, event: Stripe.Event): Promise<EventOutcome> {
  switch (event.type) {
    case "checkout.session.completed":
      return applyCheckout(exec, event.data.object);
    case "customer.subscription.created":
    case "customer.subscription.updated":
      return applySubscription(exec, event.data.object, false, event.created);
    case "customer.subscription.deleted":
      return applySubscription(exec, event.data.object, true, event.created);
    default:
      // Invoice events and the rest are recorded but not acted on: the subscription event that comes with them carries the status.
      return "ignored";
  }
}

/**
 * One verified Stripe event. The event id is claimed and the event applied in ONE transaction: a repeat delivery finds the id and does
 * nothing, and a failure part-way rolls the claim back so Stripe's retry can apply it.
 */
export async function processStripeEvent(event: Stripe.Event): Promise<EventOutcome> {
  return db.transaction(async (tx) => ((await claimEvent(tx, event.id)) ? applyEvent(tx, event) : "duplicate"));
}
