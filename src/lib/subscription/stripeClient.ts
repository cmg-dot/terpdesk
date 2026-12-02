import Stripe from "stripe";

let cached: { key: string; stripe: Stripe } | null = null;

/**
 * The Stripe client, made from STRIPE_SECRET_KEY on first use. The API version is the one the pinned SDK (package.json holds an exact
 * version) was built for, so it only changes when the package is deliberately upgraded. Throws when the key is not set; callers check
 * `subscriptionConfig()` first, so that never reaches an interpreter.
 */
export function getStripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("Stripe is not configured.");
  if (!cached || cached.key !== key) cached = { key, stripe: new Stripe(key, { maxNetworkRetries: 2, timeout: 15_000 }) };
  return cached.stripe;
}
