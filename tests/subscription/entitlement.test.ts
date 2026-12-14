import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TRIAL_DAYS, subscriptionConfig } from "@/lib/subscription/config";
import { OPEN_ENTITLEMENT, entitlementOf, proViewOf } from "@/lib/subscription/entitlement";
import type { EntitlementFacts, SubscriptionFacts } from "@/lib/subscription/entitlement";

/** The one rule: who has Pro right now, from the Stripe row alone (the trial is Stripe's own, opt-in, card required). Pure. */

const DAY = 86_400_000;
const at = (iso: string): Date => new Date(iso);
const sub = (over: Partial<SubscriptionFacts>): SubscriptionFacts => ({ stripeStatus: "active", currentPeriodEnd: null, cancelAtPeriodEnd: false, pastDueSince: null, ...over });
const facts = (subscription: SubscriptionFacts | null = null): EntitlementFacts => ({ subscription });

describe("subscriptionConfig", () => {
  const env = { PRO_ROLLOUT_AT: "2026-12-10T00:00:00Z", STRIPE_SECRET_KEY: "sk_test_x", STRIPE_WEBHOOK_SECRET: "whsec_x", STRIPE_PRICE_ID: "price_x" };
  it("is on only when all four values are set", () => {
    assert.deepEqual(subscriptionConfig(env), { priceId: "price_x" });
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

describe("the trial is Stripe's, opt-in, 14 days (2026-12-15: card required, like Canva and Netflix)", () => {
  it("is 14 days", () => {
    assert.equal(TRIAL_DAYS, 14);
  });
  it("nobody gets Pro without a subscription: no row, or a customer row that never subscribed, is free", () => {
    const now = at("2026-12-16T00:00:00Z");
    for (const f of [facts(), facts(sub({ stripeStatus: "none" }))]) {
      const e = entitlementOf(f, now);
      assert.deepEqual([e.state, e.canUsePro, e.trialEndsAt, e.trialUsed], ["free", false, null, false]);
    }
  });
  it("Stripe's trialing status is the trial: Pro, ending at the period end (Stripe's trial_end)", () => {
    const end = at("2026-12-30T00:00:00Z");
    const e = entitlementOf(facts(sub({ stripeStatus: "trialing", currentPeriodEnd: end })), at("2026-12-20T00:00:00Z"));
    assert.deepEqual([e.state, e.canUsePro, e.trialEndsAt?.getTime(), e.trialUsed], ["trialing", true, end.getTime(), true]);
  });
  it("a trial cancelled before it ends is canceling, with Pro to the trial's end", () => {
    const end = at("2026-12-30T00:00:00Z");
    const e = entitlementOf(facts(sub({ stripeStatus: "trialing", cancelAtPeriodEnd: true, currentPeriodEnd: end })), at("2026-12-20T00:00:00Z"));
    assert.deepEqual([e.state, e.canUsePro, e.periodEnd?.getTime()], ["canceling", true, end.getTime()]);
  });
  it("anyone who ever had a Stripe subscription has used the trial, whatever its status now", () => {
    for (const status of ["active", "canceled", "past_due", "unpaid", "incomplete_expired"]) assert.equal(entitlementOf(facts(sub({ stripeStatus: status })), at("2027-03-01T00:00:00Z")).trialUsed, true, status);
  });
});

describe("entitlementOf: Stripe", () => {
  const late = at("2027-03-01T00:00:00Z");
  it("an active subscription has Pro", () => {
    const e = entitlementOf(facts(sub({ stripeStatus: "active", currentPeriodEnd: at("2027-04-01T00:00:00Z") })), late);
    assert.deepEqual([e.state, e.canUsePro], ["active", true]);
  });
  it("a cancelled-at-period-end subscription is canceling, with Pro until the period ends", () => {
    const row = sub({ cancelAtPeriodEnd: true, currentPeriodEnd: at("2027-03-10T00:00:00Z") });
    const before = entitlementOf(facts(row), late);
    assert.deepEqual([before.state, before.canUsePro, before.periodEnd?.toISOString()], ["canceling", true, "2027-03-10T00:00:00.000Z"]);
    const after = entitlementOf(facts(row), at("2027-03-10T00:00:00Z"));
    assert.deepEqual([after.state, after.canUsePro], ["free", false]);
  });
  it("past_due keeps Pro for 14 days and is free from day 14", () => {
    const since = at("2027-02-20T00:00:00Z");
    const row = sub({ stripeStatus: "past_due", pastDueSince: since });
    const day13 = entitlementOf(facts(row), new Date(since.getTime() + 13 * DAY));
    assert.deepEqual([day13.state, day13.canUsePro, day13.graceEndsAt?.getTime()], ["past_due", true, since.getTime() + 14 * DAY]);
    const day14 = entitlementOf(facts(row), new Date(since.getTime() + 14 * DAY));
    assert.deepEqual([day14.state, day14.canUsePro], ["free", false]);
  });
  it("a cancelled subscription is free, and so is every status that grants nothing", () => {
    for (const status of ["canceled", "unpaid", "incomplete", "incomplete_expired", "paused", "none"]) {
      const e = entitlementOf(facts(sub({ stripeStatus: status })), late);
      assert.deepEqual([status, e.state, e.canUsePro], [status, "free", false]);
    }
  });
});

describe("proViewOf", () => {
  const now = at("2026-12-20T12:00:00Z");
  it("rounds the days left of Stripe's trial up, and says the trial is used", () => {
    const e = entitlementOf(facts(sub({ stripeStatus: "trialing", currentPeriodEnd: at("2026-12-24T00:00:00Z") })), now);
    const view = proViewOf(e, true, now);
    assert.deepEqual([view.state, view.trialDaysLeft, view.enforced, view.trialUsed], ["trialing", 4, true, true], "3.5 days after Dec 20 noon");
  });
  it("has no days left outside a trial and sends dates as text", () => {
    const e = entitlementOf(facts(sub({ currentPeriodEnd: at("2027-04-01T00:00:00Z") })), now);
    const view = proViewOf(e, true, now);
    assert.equal(view.trialDaysLeft, null);
    assert.equal(view.periodEnd, "2027-04-01T00:00:00.000Z");
  });
  it("is open and not enforced for the open entitlement", () => {
    assert.deepEqual(proViewOf(OPEN_ENTITLEMENT, false, now), { enforced: false, canUsePro: true, state: "off", trialDaysLeft: null, periodEnd: null, trialUsed: false });
  });
});
