import type Stripe from "stripe";
import { getBaseUrl } from "@/lib/baseUrl";
import { logError } from "@/lib/logError";
import { MIN_TRIAL_END_HOURS, subscriptionConfig } from "@/lib/subscription/config";
import { getInterpreterEntitlement } from "@/lib/subscription/service";
import { getStripe } from "@/lib/subscription/stripeClient";
import { findSubscription } from "@/lib/subscription/store";
import { saveCustomer } from "@/lib/subscription/subscriptionStore";

/** The three Stripe calls the page needs, as a small shape so a test can stand in for Stripe. */
export interface StripeApi {
  customers: { create(params: Stripe.CustomerCreateParams): Promise<{ id: string }> };
  checkout: { sessions: { create(params: Stripe.Checkout.SessionCreateParams): Promise<{ url: string | null }> } };
  billingPortal: { sessions: { create(params: Stripe.BillingPortal.SessionCreateParams): Promise<{ url: string }> } };
}

export type CheckoutResult = { ok: true; url: string } | { ok: false; reason: "off" | "already_subscribed" | "failed" };
export type PortalResult = { ok: true; url: string } | { ok: false; reason: "off" | "no_account" | "failed" };

const HOUR_MS = 3_600_000;
const UNSETTLED = new Set(["past_due", "unpaid", "incomplete"]);

/**
 * The Checkout Session for one interpreter. They keep the days left of their free trial: `trial_end` is the trial's own end, passed only
 * when Stripe will accept it (48 hours or more ahead). Under that, or after the trial, billing starts at once. No email is sent from
 * here; Checkout asks for it.
 */
export function checkoutParams(i: { interpreterId: string; customerId: string; priceId: string; trialEndsAt: Date; now: Date; baseUrl: string }): Stripe.Checkout.SessionCreateParams {
  const keepsTrial = i.trialEndsAt.getTime() - i.now.getTime() >= MIN_TRIAL_END_HOURS * HOUR_MS;
  return {
    mode: "subscription",
    customer: i.customerId,
    client_reference_id: i.interpreterId,
    // Always $9.00 USD, exactly as the Terms say: no converted currency for visitors outside the US.
    adaptive_pricing: { enabled: false },
    line_items: [{ price: i.priceId, quantity: 1 }],
    success_url: `${i.baseUrl}/upgrade?status=success`,
    cancel_url: `${i.baseUrl}/upgrade?status=cancelled`,
    subscription_data: { metadata: { interpreter_id: i.interpreterId }, ...(keepsTrial ? { trial_end: Math.floor(i.trialEndsAt.getTime() / 1000) } : {}) },
  };
}

export async function startCheckout(interpreterId: string, now: Date = new Date(), stripe?: StripeApi): Promise<CheckoutResult> {
  const config = subscriptionConfig();
  if (!config) return { ok: false, reason: "off" };
  try {
    const entitlement = await getInterpreterEntitlement(interpreterId, now);
    if (entitlement.state === "active" || entitlement.state === "canceling" || entitlement.state === "past_due") return { ok: false, reason: "already_subscribed" };
    const api = stripe ?? getStripe();
    const existing = await findSubscription(interpreterId);
    // A subscription that is behind on payment is still there in Stripe, whatever the grace says: paying for a second one would leave
    // two on one customer. The portal is where the card is fixed, so that is where they go.
    if (existing && UNSETTLED.has(existing.stripeStatus)) {
      const portal = await startPortal(interpreterId, api);
      return portal.ok ? portal : { ok: false, reason: portal.reason === "no_account" ? "failed" : portal.reason };
    }
    let customerId = existing?.stripeCustomerId ?? null;
    if (!customerId) {
      const created = await api.customers.create({ metadata: { interpreter_id: interpreterId } });
      await saveCustomer(interpreterId, created.id);
      // If two tabs raced, the row that won is the one to use.
      customerId = (await findSubscription(interpreterId))?.stripeCustomerId ?? created.id;
    }
    const session = await api.checkout.sessions.create(
      checkoutParams({ interpreterId, customerId, priceId: config.priceId, trialEndsAt: entitlement.trialEndsAt ?? now, now, baseUrl: getBaseUrl() }),
    );
    return session.url ? { ok: true, url: session.url } : { ok: false, reason: "failed" };
  } catch (err) {
    logError("subscription.checkout", err);
    return { ok: false, reason: "failed" };
  }
}

/** The Billing Portal for the interpreter's own Stripe customer (read from the database, never from the request). */
export async function startPortal(interpreterId: string, stripe?: StripeApi): Promise<PortalResult> {
  if (!subscriptionConfig()) return { ok: false, reason: "off" };
  try {
    const row = await findSubscription(interpreterId);
    if (!row) return { ok: false, reason: "no_account" };
    const session = await (stripe ?? getStripe()).billingPortal.sessions.create({ customer: row.stripeCustomerId, return_url: `${getBaseUrl()}/upgrade` });
    return { ok: true, url: session.url };
  } catch (err) {
    logError("subscription.portal", err);
    return { ok: false, reason: "failed" };
  }
}
