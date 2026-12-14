import { PAST_DUE_GRACE_DAYS } from "@/lib/subscription/config";

/**
 * Who has Interpreter Pro right now. Pure: the caller reads the Stripe row, if there is one, and the clock. There is no automatic trial:
 * the free trial is Stripe's own (opt-in, card required), so Pro comes only from a subscription that is trialing, active, canceling to a
 * date still ahead, or past due within the grace.
 */

const DAY_MS = 86_400_000;

export type ProState = "off" | "trialing" | "active" | "canceling" | "past_due" | "free";

export interface SubscriptionFacts {
  /** Stripe's own status word (active, trialing, past_due, canceled, unpaid, incomplete, paused), or "none" before any subscription. */
  stripeStatus: string;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  pastDueSince: Date | null;
}

export interface EntitlementFacts {
  subscription: SubscriptionFacts | null;
}

export interface Entitlement {
  canUsePro: boolean;
  state: ProState;
  /** The end of Stripe's trial while trialing (Stripe's current period end is the trial's end). */
  trialEndsAt: Date | null;
  periodEnd: Date | null;
  graceEndsAt: Date | null;
  /** Whether this interpreter has ever had a Stripe subscription, so the free trial is no longer theirs to start. */
  trialUsed: boolean;
}

/** Everything allowed: Pro is not switched on, or the facts could not be read (a paying user is never locked out by a blip). */
export const OPEN_ENTITLEMENT: Entitlement = { canUsePro: true, state: "off", trialEndsAt: null, periodEnd: null, graceEndsAt: null, trialUsed: false };

/** The subscription's own claim on Pro, or null when it grants none. */
function fromSubscription(s: SubscriptionFacts, now: Date): Pick<Entitlement, "state" | "trialEndsAt" | "periodEnd" | "graceEndsAt"> | null {
  if (s.stripeStatus === "active" || s.stripeStatus === "trialing") {
    if (!s.cancelAtPeriodEnd) {
      return s.stripeStatus === "trialing"
        ? { state: "trialing", trialEndsAt: s.currentPeriodEnd, periodEnd: s.currentPeriodEnd, graceEndsAt: null }
        : { state: "active", trialEndsAt: null, periodEnd: s.currentPeriodEnd, graceEndsAt: null };
    }
    return s.currentPeriodEnd && now.getTime() < s.currentPeriodEnd.getTime() ? { state: "canceling", trialEndsAt: null, periodEnd: s.currentPeriodEnd, graceEndsAt: null } : null;
  }
  if (s.stripeStatus === "past_due" && s.pastDueSince) {
    const graceEndsAt = new Date(s.pastDueSince.getTime() + PAST_DUE_GRACE_DAYS * DAY_MS);
    return now.getTime() < graceEndsAt.getTime() ? { state: "past_due", trialEndsAt: null, periodEnd: s.currentPeriodEnd, graceEndsAt } : null;
  }
  return null;
}

export function entitlementOf(facts: EntitlementFacts, now: Date): Entitlement {
  const s = facts.subscription;
  const trialUsed = s !== null && s.stripeStatus !== "none";
  const paid = s ? fromSubscription(s, now) : null;
  if (paid) return { canUsePro: true, trialUsed, ...paid };
  return { canUsePro: false, state: "free", trialEndsAt: null, periodEnd: s?.currentPeriodEnd ?? null, graceEndsAt: null, trialUsed };
}

/** What the browser is told: the answer and the dates as text, never the facts. */
export interface ProView {
  enforced: boolean;
  canUsePro: boolean;
  state: ProState;
  trialDaysLeft: number | null;
  periodEnd: string | null;
  trialUsed: boolean;
}

export function proViewOf(entitlement: Entitlement, enforced: boolean, now: Date): ProView {
  const left = entitlement.state === "trialing" && entitlement.trialEndsAt ? Math.ceil((entitlement.trialEndsAt.getTime() - now.getTime()) / DAY_MS) : null;
  return {
    enforced,
    canUsePro: entitlement.canUsePro,
    state: entitlement.state,
    trialDaysLeft: left,
    periodEnd: entitlement.periodEnd ? entitlement.periodEnd.toISOString() : null,
    trialUsed: entitlement.trialUsed,
  };
}
