import { PAST_DUE_GRACE_DAYS, TRIAL_DAYS } from "@/lib/subscription/config";
import type { SubscriptionConfig } from "@/lib/subscription/config";

/**
 * Who has Interpreter Pro right now. Pure: the caller reads the two facts (the login's creation date, and the Stripe row if there is one)
 * and the clock. The free trial (TRIAL_DAYS) is computed, not stored, so no interpreter needs a row until they start a Checkout.
 */

const DAY_MS = 86_400_000;

export type ProState = "off" | "trialing" | "active" | "canceling" | "past_due" | "free";

export interface SubscriptionFacts {
  /** Stripe's own status word (active, trialing, past_due, canceled, unpaid, incomplete, paused, none, ...). */
  stripeStatus: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: Date | null;
}

export interface EntitlementFacts {
  loginCreatedAt: Date | null;
  subscription: SubscriptionFacts | null;
}

export interface Entitlement {
  canUsePro: boolean;
  state: ProState;
  trialEndsAt: Date | null;
  periodEnd: Date | null;
  graceEndsAt: Date | null;
}

/** Everything allowed: Pro is not switched on, or the facts could not be read (a paying user is never locked out by a blip). */
export const OPEN_ENTITLEMENT: Entitlement = { canUsePro: true, state: "off", trialEndsAt: null, periodEnd: null, graceEndsAt: null };

/** The later of the rollout and the login's creation, plus TRIAL_DAYS (14). An unknown creation date counts as the rollout. */
export function trialEndsAtOf(loginCreatedAt: Date | null, config: SubscriptionConfig): Date {
  const start = loginCreatedAt && loginCreatedAt.getTime() > config.rolloutAt.getTime() ? loginCreatedAt : config.rolloutAt;
  return new Date(start.getTime() + TRIAL_DAYS * DAY_MS);
}

/** The subscription's own claim on Pro, or null when it grants none (the trial may still apply). */
function fromSubscription(s: SubscriptionFacts, now: Date): Pick<Entitlement, "state" | "periodEnd" | "graceEndsAt"> | null {
  if (s.stripeStatus === "active" || s.stripeStatus === "trialing") {
    if (!s.cancelAtPeriodEnd) return { state: "active", periodEnd: s.currentPeriodEnd, graceEndsAt: null };
    return s.currentPeriodEnd && now.getTime() < s.currentPeriodEnd.getTime() ? { state: "canceling", periodEnd: s.currentPeriodEnd, graceEndsAt: null } : null;
  }
  if (s.stripeStatus === "past_due" && s.pastDueSince) {
    const graceEndsAt = new Date(s.pastDueSince.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS);
    return now.getTime() < graceEndsAt.getTime() ? { state: "past_due", periodEnd: s.currentPeriodEnd, graceEndsAt } : null;
  }
  return null;
}

export function entitlementOf(facts: EntitlementFacts, now: Date, config: SubscriptionConfig): Entitlement {
  const trialEndsAt = trialEndsAtOf(facts.loginCreatedAt, config);
  const paid = facts.subscription ? fromSubscription(facts.subscription, now) : null;
  if (paid) return { canUsePro: true, trialEndsAt, ...paid };
  const periodEnd = facts.subscription?.currentPeriodEnd ?? null;
  if (now.getTime() < trialEndsAt.getTime()) return { canUsePro: true, state: "trialing", trialEndsAt, periodEnd, graceEndsAt: null };
  return { canUsePro: false, state: "free", trialEndsAt, periodEnd, graceEndsAt: null };
}

/** What the browser is told: the answer and the dates as text, never the facts. */
export interface ProView {
  enforced: boolean;
  canUsePro: boolean;
  state: ProState;
  trialDaysLeft: number | null;
  periodEnd: string | null;
}

export function proViewOf(entitlement: Entitlement, enforced: boolean, now: Date): ProView {
  const left = entitlement.state === "trialing" && entitlement.trialEndsAt ? Math.ceil((entitlement.trialEndsAt.getTime() - now.getTime()) / DAY_MS) : null;
  return { enforced, canUsePro: entitlement.canUsePro, state: entitlement.state, trialDaysLeft: left, periodEnd: entitlement.periodEnd ? entitlement.periodEnd.toISOString() : null };
}
