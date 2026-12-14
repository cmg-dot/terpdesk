/** Interpreter Pro: the fixed numbers, and the switch. Pure. */
/** The free trial: 14 days, 2 weeks (Christy, 2026-12-14). Checkout's `trial_end` and the Terms follow it. */
export const TRIAL_DAYS = 14;
export const PAST_DUE_GRACE_DAYS = 14;
/** Stripe will not start a Checkout subscription's trial less than this far ahead. */
export const MIN_TRIAL_END_HOURS = 48;

export interface SubscriptionConfig {
  /** When the trial clock starts for everyone who already had a login. */
  rolloutAt: Date;
  priceId: string;
}

const set = (value: string | undefined): string | null => {
  const text = value?.trim();
  return text ? text : null;
};

/**
 * The subscription settings, or null when Pro is not switched on. It is on only when PRO_ROLLOUT_AT (an ISO date) and all three Stripe
 * values are set; on any deployment without them, no one is gated and no upgrade screen shows.
 */
export function subscriptionConfig(env: Record<string, string | undefined> = process.env): SubscriptionConfig | null {
  const rollout = set(env.PRO_ROLLOUT_AT);
  const priceId = set(env.STRIPE_PRICE_ID);
  if (!rollout || !priceId || !set(env.STRIPE_SECRET_KEY) || !set(env.STRIPE_WEBHOOK_SECRET)) return null;
  const rolloutAt = new Date(rollout);
  return Number.isNaN(rolloutAt.getTime()) ? null : { rolloutAt, priceId };
}
