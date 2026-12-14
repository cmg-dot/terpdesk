/** Interpreter Pro: the fixed numbers, and the switch. Pure. */
/** Stripe's opt-in free trial, card required: 14 days, once per account (2026-12-15). Checkout's `trial_period_days` and the Terms follow it. */
export const TRIAL_DAYS = 14;
export const PAST_DUE_GRACE_DAYS = 14;

export interface SubscriptionConfig {
  priceId: string;
}

const set = (value: string | undefined): string | null => {
  const text = value?.trim();
  return text ? text : null;
};

/**
 * The subscription settings, or null when Pro is not switched on. It is on only when PRO_ROLLOUT_AT (an ISO date, now only the switch: no
 * one gets a trial from it) and all three Stripe values are set; on any deployment without them, no one is gated and no upgrade screen shows.
 */
export function subscriptionConfig(env: Record<string, string | undefined> = process.env): SubscriptionConfig | null {
  const rollout = set(env.PRO_ROLLOUT_AT);
  const priceId = set(env.STRIPE_PRICE_ID);
  if (!rollout || !priceId || !set(env.STRIPE_SECRET_KEY) || !set(env.STRIPE_WEBHOOK_SECRET)) return null;
  return Number.isNaN(new Date(rollout).getTime()) ? null : { priceId };
}
