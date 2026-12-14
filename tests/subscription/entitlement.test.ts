import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TRIAL_DAYS, subscriptionConfig } from "@/lib/subscription/config";
import type { SubscriptionConfig } from "@/lib/subscription/config";
import { OPEN_ENTITLEMENT, entitlementOf, proViewOf, trialEndsAtOf } from "@/lib/subscription/entitlement";
import type { EntitlementFacts, SubscriptionFacts } from "@/lib/subscription/entitlement";

/** The one rule: who has Pro right now, from the login's age and the Stripe row. Pure. */

const DAY = 86_400_000;
const ROLLOUT = new Date("2026-12-10T00:00:00Z");
const config: SubscriptionConfig = { rolloutAt: ROLLOUT, priceId: "price_test" };
const at = (iso: string): Date => new Date(iso);
const sub = (over: Partial<SubscriptionFacts>): SubscriptionFacts => ({ stripeStatus: "active", currentPeriodEnd: null, cancelAtPeriodEnd: false, pastDueSince: null, ...over });
const facts = (loginCreatedAt: Date | null, subscription: SubscriptionFacts | null = null): EntitlementFacts => ({ loginCreatedAt, subscription });
const OLD = at("2026-06-01T00:00:00Z");

describe("subscriptionConfig", () => {
  const env = { PRO_ROLLOUT_AT: "2026-12-10T00:00:00Z", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_PRICE_ID: "price_x" };
  it("is on only when all four values are set", () => {
    const on = subscriptionConfig(env);
    assert.equal(on?.priceId, "price_x");
    assert.equal(on?.rolloutAt.toISOString(), "2026-12-10T00:00:00.000Z");
  });
  it("is off when any one is missing or blank", () => {
    for (const key of Object.keys(env)) {
      assert.equal(subscriptionConfig({ ...env, [key]: undefined }), null, `${key} missing`);
      assert.equal(subscriptionConfig({ ...env, [key]: "  " }), null, `${key} blank`);
    }
  });
  it("is off when the rollout date does not parse", () => {
    assert.equal(subscriptionConfig({ ...env, PRO_ROLLOUT_AT: "soon" }), null);
  });
});

describe("trialEndsAtOf (a 14-day trial: Christy, 2026-12-14)", () => {
  it("the trial is 14 days", () => {
    assert.equal(TRIAL_DAYS, 14);
  });
  it("gives a login made before the rollout 14 days from the rollout", () => {
    assert.equal(trialEndsAtOf(OLD, config).getTime(), ROLLOUT.getTime() + 14 * DAY);
  });
  it("gives a login made after the rollout 14 days from sign-up", () => {
    const created = at("2026-12-15T09:00:00Z");
    assert.equal(trialEndsAtOf(created, config).getTime(), created.getTime() + 14 * DAY);
  });
  it("treats an unknown login date as the rollout", () => {
    assert.equal(trialEndsAtOf(null, config).getTime(), ROLLOUT.getTime() + 14 * DAY);
  });
});

describe("entitlementOf: the trial", () => {
  const end = ROLLOUT.getTime() + 14 * DAY;
  it("is trialing up to the last millisecond", () => {
    const e = entitlementOf(facts(OLD), new Date(end - 1), config);
    assert.equal(e.state, "trialing");
    assert.equal(e.canUsePro, true);
    assert.equal(e.trialEndsAt?.getTime(), end);
  });
  it("is free at the instant the trial ends", () => {
    const e = entitlementOf(facts(OLD), new Date(end), config);
    assert.equal(e.state, "free");
    assert.equal(e.canUsePro, false);
  });
});

describe("entitlementOf: Stripe", () => {
  const late = at("2027-03-01T00:00:00Z");
  it("an active subscription has Pro", () => {
    const e = entitlementOf(facts(OLD, sub({ stripeStatus: "active", currentPeriodEnd: at("2027-04-01T00:00:00Z") })), late, config);
    assert.deepEqual([e.state, e.canUsePro], ["active", true]);
  });
  it("Stripe's own trialing status counts as active", () => {
    assert.equal(entitlementOf(facts(OLD, sub({ stripeStatus: "trialing" })), late, config).state, "active");
  });
  it("a cancelled-at-period-end subscription is canceling, with Pro until the period ends", () => {
    const row = sub({ cancelAtPeriodEnd: true, currentPeriodEnd: at("2027-03-10T00:00:00Z") });
    const before = entitlementOf(facts(OLD, row), late, config);
    assert.deepEqual([before.state, before.canUsePro, before.periodEnd?.toISOString()], ["canceling", true, "2027-03-10T00:00:00.000Z"]);
    const after = entitlementOf(facts(OLD, row), at("2027-03-10T00:00:00Z"), config);
    assert.deepEqual([after.state, after.canUsePro], ["free", false]);
  });
  it("past_due keeps Pro for 14 days and is free from day 14", () => {
    const since = at("2027-02-20T00:00:00Z");
    const row = sub({ stripeStatus: "past_due", pastDueSince: since });
    const day13 = entitlementOf(facts(OLD, row), new Date(since.getTime() + 13 * DAY), config);
    assert.deepEqual([day13.state, day13.canUsePro, day13.graceEndsAt?.getTime()], ["past_due", true, since.getTime() + 14 * DAY]);
    const day14 = entitlementOf(facts(OLD, row), new Date(since.getTime() + 14 * DAY), config);
    assert.deepEqual([day14.state, day14.canUsePro], ["free", false]);
  });
  it("a cancelled subscription mid-trial falls back to the trial", () => {
    const e = entitlementOf(facts(OLD, sub({ stripeStatus: "canceled" })), at("2026-12-20T00:00:00Z"), config);
    assert.deepEqual([e.state, e.canUsePro], ["trialing", true]);
  });
  it("a cancelled subscription after the trial is free, and so is every status that grants nothing", () => {
    for (const status of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused", "none"]) {
      const e = entitlementOf(facts(OLD, sub({ stripeStatus: status })), late, config);
      assert.deepEqual([status, e.state, e.canUsePro], [status, "free", false]);
    }
  });
});

describe("proViewOf", () => {
  const now = at("2026-12-20T12:00:00Z");
  it("rounds the days left up while trialing", () => {
    const e = entitlementOf(facts(OLD), now, config);
    const view = proViewOf(e, true, now);
    assert.equal(view.state, "trialing");
    assert.equal(view.trialDaysLeft, Math.ceil((ROLLOUT.getTime() + 14 * DAY - now.getTime()) / DAY));
    assert.equal(view.trialDaysLeft, 4, "Dec 10 + 14 days = Dec 24, 3.5 days after Dec 20 noon");
    assert.equal(view.enforced, true);
  });
  it("has no days left outside a trial and sends dates as text", () => {
    const e = entitlementOf(facts(OLD, sub({ currentPeriodEnd: at("2027-04-01T00:00:00Z") })), now, config);
    const view = proViewOf(e, true, now);
    assert.equal(view.trialDaysLeft, null);
    assert.equal(view.periodEnd, "2027-04-01T00:00:00.000Z");
  });
  it("is open and not enforced for the open entitlement", () => {
    assert.deepEqual(proViewOf(OPEN_ENTITLEMENT, false, now), { enforced: false, canUsePro: true, state: "off", trialDaysLeft: null, periodEnd: null });
  });
});
