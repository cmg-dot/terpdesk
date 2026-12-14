import type Stripe from "stripe";
import { getBaseUrl } from "@/lib/baseUrl";
import { logError } from "@/lib/logError";
import { TRIAL_DAYS, subscriptionConfig } from "@/lib/subscription/config";
import { getInterpreterEntitlement } from "@/lib/subscription/service";
import { getStripe } from "@/lib/subscription/stripeClient";
import { findSubscription } from "@/lib/subscription/store";
import { saveCustomer } from "@/lib/subscription/subscriptionStore";

/** The four Stripe calls the page needs, as a small shape so a test can stand in for Stripe. */
export interface StripeApi {
  customers: { create(params: Stripe.CustomerCreateParams): Promise<{ id: string }> };
  checkout: { sessions: { create(params: Stripe.Checkout.SessionCreateParams): Promise<{ url: string | null }> } };
  billingPortal: { sessions: { create(params: Stripe.BillingPortal.SessionCreateParams): Promise<{ url: string }> } };
  subscriptions: { list(params: Stripe.SubscriptionListParams): Promise<{ data: { status: string }[] }> };
}

export type CheckoutResult = { ok: true; url: string } | { ok: false; reason: "off" | "already_subscribed" | "failed" };
export type PortalResult = { ok: true; url: string } | { ok: false; reason: "off" | "no_account" | "failed" };

const UNSETTLED = new Set(["past_due", "unpaid", "incomplete"]);
const SUBSCRIBED = new Set(["active", "trialing", "canceling", "past_due"]);

/**
 * The Checkout Session for one interpreter. A first-time subscriber gets Stripe's 14-day trial (`trial_period_days`); anyone who has
 * subscribed before is billed at once. A card is always collected, trial or not. No email is sent from here; Checkout asks for it.
 */
export function checkoutParams(i: { interpreterId: string; customerId: string; priceId: string; freeTrial: boolean; baseUrl: string }): Stripe.Checkout.SessionCreateParams {
  return {
    mode: "subscription",
    customer: i.customerId,
    client_reference_id: i.interpreterId,
    // Always $9.00 USD, exactly as the Terms say: no converted currency for visitors outside the US.
    adaptive_pricing: { enabled: false },
    payment_method_collection: "always",
    line_items: [{ price: i.priceId, quantity: 1 }],
    success_url: `${i.baseUrl}/upgrade?status=success`,
    cancel_url: `${i.baseUrl}/upgrade?status=cancelled`,
    subscription_data: { metadata: { interpreter_id: i.interpreterId }, ...(i.freeTrial ? { trial_period_days: TRIAL_DAYS } : {}) },
  };
}

export async function startCheckout(interpreterId: string, now: Date = new Date(), stripe?: StripeApi): Promise<CheckoutResult> {
  const config = subscriptionConfig();
  if (!config) return { ok: false, reason: "off" };
  try {
    const entitlement = await getInterpreterEntitlement(interpreterId, now);
    if (SUBSCRIBED.has(entitlement.state)) return { ok: false, reason: "already_subscribed" };
    const api = stripe ?? getStripe();
    const existing = await findSubscription(interpreterId);
    // A subscription that is behind on payment is still there in Stripe, whatever the grace says: paying for a second one would leave
    // two on one customer. The portal is where the card is fixed, so that is where they go.
    if (existing && UNSETTLED.has(existing.stripeStatus)) {
      const portal = await startPortal(interpreterId, api);
      return portal.ok ? portal : { ok: false, reason: portal.reason === "no_account" ? "failed" : portal.reason };
    }
    let customerId = existing?.stripeCustomerId ?? null;
    // The trial is once per account: not if our row has seen a subscription, nor if Stripe has one our row has not heard of yet.
    let freeTrial = !existing || existing.stripeStatus === "none";
    if (customerId) {
      const [latest] = (await api.subscriptions.list({ customer: customerId, status: "all", limit: 1 })).data;
      // A Checkout finished a moment ago whose webhook has not landed: a second one would be a second subscription.
      if (latest && (latest.status === "active" || latest.status === "trialing")) return { ok: false, reason: "already_subscribed" };
      if (latest) freeTrial = false;
    } else {
      const created = await api.customers.create({ metadata: { interpreter_id: interpreterId } });
      await saveCustomer(interpreterId, created.id);
      // If two tabs raced, the row that won is the one to use.
      customerId = (await findSubscription(interpreterId))?.stripeCustomerId ?? created.id;
    }
    const session = await api.checkout.sessions.create(checkoutParams({ interpreterId, customerId, priceId: config.priceId, freeTrial, baseUrl: getBaseUrl() }));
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
