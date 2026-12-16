import type Stripe from "stripe";
import { z } from "zod";
import { db } from "@/db";
import { getStripe } from "@/lib/subscription/stripeClient";
import { applySubscriptionChange, claimEvent, findByCustomer, noteEventType, saveSubscriptionId } from "@/lib/subscription/subscriptionStore";
import type { Exec } from "@/lib/subscription/subscriptionStore";

export type EventOutcome = "applied" | "ignored" | "duplicate";

/** How a subscription event learns what Stripe says NOW. A small shape, so a test can stand in for Stripe; null means it no longer exists. */
export interface WebhookDeps {
  fetchSubscription: (sub: Stripe.Subscription) => Promise<Stripe.Subscription | null>;
}

export const liveSubscriptions: WebhookDeps = {
  fetchSubscription: async (sub) => {
    try {
      return await getStripe().subscriptions.retrieve(sub.id);
    } catch (err) {
      if ((err as { code?: string } | null)?.code === "resource_missing") return null;
      throw err;
    }
  },
};

const uuid = z.string().uuid();
const idOf = (value: string | { id: string } | null | undefined): string | null => (typeof value === "string" ? value : value?.id ?? null);
/** A subscription that is over for good. A new one may take its place on the same customer; nothing else may. */
const TERMINAL = new Set(["canceled", "incomplete_expired"]);

/**
 * A subscription event: status, paid-through date, cancel flag and the past-due clock, unless a newer event is already in. A customer
 * can have more than one subscription over time (a lapse, then a new Checkout): events for any other than the one stored are ignored
 * while that one is live, so an old subscription's last gasp can never overwrite or lock out the one being paid for.
 */
async function applySubscription(exec: Exec, sub: Stripe.Subscription, deleted: boolean, created: number): Promise<EventOutcome> {
  const customerId = idOf(sub.customer);
  if (!customerId) return "ignored";
  const row = await findByCustomer(exec, customerId);
  if (!row || row.stripeCustomerId !== customerId) return "ignored";
  const eventAt = new Date(created * 1000);
  if (row.stripeEventAt && eventAt.getTime() < row.stripeEventAt.getTime()) return "ignored";
  const status = deleted ? "canceled" : sub.status;
  if (row.stripeSubscriptionId && row.stripeSubscriptionId !== sub.id && (!TERMINAL.has(row.stripeStatus) || TERMINAL.has(status))) return "ignored";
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

/** A completed Checkout: remembers the subscription id, for the interpreter whose own stored customer paid, unless another is live. */
async function applyCheckout(exec: Exec, session: Stripe.Checkout.Session): Promise<EventOutcome> {
  const reference = uuid.safeParse(session.client_reference_id);
  const customerId = idOf(session.customer);
  const subscriptionId = idOf(session.subscription);
  if (!reference.success || !customerId || !subscriptionId) return "ignored";
  const row = await findByCustomer(exec, customerId);
  if (!row || row.stripeCustomerId !== customerId || row.interpreterId !== reference.data) return "ignored";
  if (row.stripeSubscriptionId && row.stripeSubscriptionId !== subscriptionId && !TERMINAL.has(row.stripeStatus)) return "ignored";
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
 * Stripe's `created` has one-second resolution and its delivery order is not guaranteed, so a created and an updated event from the same
 * second can arrive either way round. For those two, the event's own copy is replaced by Stripe's CURRENT one, so whichever arrives
 * last still leaves the live state. (A deletion is final, so its own object is used.) Null: the subscription is gone.
 */
async function withLiveSubscription(event: Stripe.Event, deps: WebhookDeps): Promise<Stripe.Event | null> {
  if (event.type !== "customer.subscription.created" && event.type !== "customer.subscription.updated") return event;
  const live = await deps.fetchSubscription(event.data.object);
  return live ? ({ ...event, data: { ...event.data, object: live } } as typeof event) : null;
}

/**
 * One verified Stripe event. The event id is claimed and the event applied in ONE transaction: a repeat delivery finds the id and does
 * nothing, and a failure part-way rolls the claim back so Stripe's retry can apply it.
 */
export async function processStripeEvent(event: Stripe.Event, deps: WebhookDeps = liveSubscriptions): Promise<EventOutcome> {
  const resolved = await withLiveSubscription(event, deps);
  if (!resolved) return "ignored";
  const outcome = await db.transaction(async (tx) => ((await claimEvent(tx, resolved.id)) ? applyEvent(tx, resolved) : "duplicate"));
  if (outcome === "applied") await noteEventType(resolved.id, resolved.type);
  return outcome;
}
