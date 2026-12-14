import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { install, interpreter, reset, state } from "../availability/harness";
import type * as Checkout from "@/lib/subscription/checkout";
import type { StripeApi } from "@/lib/subscription/checkout";

/** Checkout and the billing portal: the customer is always the session's own, and the trial is never given twice. */

let checkout: typeof Checkout;
before(async () => {
  await install();
  checkout = await import("@/lib/subscription/checkout");
});
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID", "NEXT_PUBLIC_APP_URL"] as const;
beforeEach(() => { reset(); for (const k of KEYS) delete process.env[k]; process.env.NEXT_PUBLIC_APP_URL = "https://example.test"; });
afterEach(() => { for (const k of KEYS) delete process.env[k]; });
after(() => reset());

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const SUBS = "interpreter_subscriptions";
const NOW = new Date("2026-12-20T00:00:00Z");
const turnOn = (rollout = "2025-01-01T00:00:00Z"): void => {
  process.env.PRO_ROLLOUT_AT = rollout;
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
  process.env.STRIPE_PRICE_ID = "price_x";
};
const row = (over: Record<string, unknown> = {}) => ({ stripeCustomerId: "cus_1", stripeStatus: "none", currentPeriodEnd: null, cancelAtPeriodEnd: false, pastDueSince: null, ...over });

interface Fake { api: StripeApi; customers: unknown[]; sessions: Record<string, unknown>[]; portals: Record<string, unknown>[]; lists: Record<string, unknown>[] }
const fakeStripe = (url: string | null = "https://checkout.test/s", earlier: string[] = []): Fake => {
  const fake: Fake = { customers: [], sessions: [], portals: [], lists: [], api: undefined as never };
  fake.api = {
    customers: { create: async (params) => { fake.customers.push(params); return { id: "cus_new" }; } },
    checkout: { sessions: { create: async (params) => { fake.sessions.push(params as unknown as Record<string, unknown>); return { url }; } } },
    billingPortal: { sessions: { create: async (params) => { fake.portals.push(params as unknown as Record<string, unknown>); return { url: "https://portal.test/p" }; } } },
    subscriptions: { list: async (params) => { fake.lists.push(params as unknown as Record<string, unknown>); return { data: earlier.map((status) => ({ status })) }; } },
  };
  return fake;
};
const trialOf = (session: Record<string, unknown>): unknown => (session.subscription_data as { trial_period_days?: number }).trial_period_days;

describe("checkoutParams", () => {
  const base = { interpreterId: ME, customerId: "cus_1", priceId: "price_x", baseUrl: "https://example.test" };
  it("gives a first-time subscriber a 14-day trial, with a card always collected", () => {
    const p = checkout.checkoutParams({ ...base, freeTrial: true });
    assert.equal(p.subscription_data?.trial_period_days, 14);
    assert.equal(p.payment_method_collection, "always");
    assert.equal("trial_end" in (p.subscription_data ?? {}), false);
  });
  it("gives no trial to someone who has subscribed before", () => {
    const p = checkout.checkoutParams({ ...base, freeTrial: false });
    assert.equal("trial_period_days" in (p.subscription_data ?? {}), false);
    assert.equal(p.payment_method_collection, "always");
  });
  it("is a monthly subscription for the one price, for this customer and interpreter, returning to /upgrade", () => {
    const p = checkout.checkoutParams({ ...base, freeTrial: false });
    assert.equal(p.mode, "subscription");
    assert.equal(p.customer, "cus_1");
    assert.equal(p.client_reference_id, ME);
    assert.deepEqual(p.line_items, [{ price: "price_x", quantity: 1 }]);
    assert.equal(p.success_url, "https://example.test/upgrade?status=success");
    assert.equal(p.cancel_url, "https://example.test/upgrade?status=cancelled");
    assert.equal(p.subscription_data?.metadata?.interpreter_id, ME);
    assert.equal("customer_email" in p, false, "no email is sent to Stripe");
    assert.deepEqual(p.adaptive_pricing, { enabled: false }, "always $9.00 USD, never a converted currency");
  });
});

describe("startCheckout", () => {
  it("is off, and never calls Stripe, when Pro is not switched on", async () => {
    const fake = fakeStripe();
    assert.deepEqual(await checkout.startCheckout(ME, NOW, fake.api), { ok: false, reason: "off" });
    assert.equal(fake.customers.length + fake.sessions.length, 0);
  });
  it("refuses someone who already subscribes, however they subscribe, including during Stripe's trial", async () => {
    turnOn();
    for (const over of [{ stripeStatus: "active" }, { stripeStatus: "trialing", currentPeriodEnd: new Date("2026-12-30T00:00:00Z") }, { stripeStatus: "active", cancelAtPeriodEnd: true, currentPeriodEnd: new Date("2027-06-01T00:00:00Z") }, { stripeStatus: "past_due", pastDueSince: new Date("2026-12-19T00:00:00Z") }]) {
      reset(); state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }]; state.rows[SUBS] = [row(over)];
      const fake = fakeStripe();
      assert.deepEqual(await checkout.startCheckout(ME, NOW, fake.api), { ok: false, reason: "already_subscribed" }, JSON.stringify(over));
      assert.equal(fake.sessions.length, 0);
    }
  });
  it("sends a past-due, unpaid or incomplete subscription to the billing portal, never to a second Checkout, even after the grace is over", async () => {
    turnOn();
    for (const status of ["past_due", "unpaid", "incomplete"]) {
      reset(); state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }];
      state.rows[SUBS] = [row({ stripeStatus: status, pastDueSince: new Date(NOW.getTime() - 30 * 86_400_000) })];
      const fake = fakeStripe();
      assert.deepEqual(await checkout.startCheckout(ME, NOW, fake.api), { ok: true, url: "https://portal.test/p" }, status);
      assert.equal(fake.sessions.length, 0, `${status}: no second subscription`);
      assert.equal(fake.portals[0].customer, "cus_1", status);
    }
  });
  it("makes the customer once, saves it, and gives a first-time subscriber the 14-day trial", async () => {
    turnOn();
    const fake = fakeStripe();
    assert.deepEqual(await checkout.startCheckout(ME, NOW, fake.api), { ok: true, url: "https://checkout.test/s" });
    assert.equal(fake.customers.length, 1);
    assert.deepEqual((fake.customers[0] as { metadata: unknown }).metadata, { interpreter_id: ME });
    assert.equal(state.inserted.filter((i) => i.table === SUBS).length, 1);
    assert.equal(fake.sessions[0].customer, "cus_new");
    assert.equal(trialOf(fake.sessions[0]), 14);
  });
  it("reuses a stored customer that never subscribed, asks Stripe, and still gives the trial", async () => {
    turnOn();
    state.rows[SUBS] = [row()];
    const fake = fakeStripe();
    assert.equal((await checkout.startCheckout(ME, NOW, fake.api)).ok, true);
    assert.equal(fake.customers.length, 0);
    assert.equal(fake.sessions[0].customer, "cus_1");
    assert.deepEqual(fake.lists[0], { customer: "cus_1", status: "all", limit: 1 });
    assert.equal(trialOf(fake.sessions[0]), 14);
  });
  it("gives no trial to someone who subscribed before, by our row or by Stripe's own record", async () => {
    turnOn();
    state.rows[SUBS] = [row({ stripeStatus: "canceled" })];
    const ours = fakeStripe();
    assert.equal((await checkout.startCheckout(ME, NOW, ours.api)).ok, true);
    assert.equal(trialOf(ours.sessions[0]), undefined, "our row says they subscribed before");
    reset(); state.rows[SUBS] = [row()];
    const theirs = fakeStripe(undefined, ["canceled"]);
    assert.equal((await checkout.startCheckout(ME, NOW, theirs.api)).ok, true);
    assert.equal(trialOf(theirs.sessions[0]), undefined, "Stripe says they subscribed before (our row had not heard yet)");
  });
  it("refuses a second subscription Stripe already has that our row has not heard of yet", async () => {
    turnOn();
    for (const status of ["active", "trialing"]) {
      reset(); state.rows[SUBS] = [row()];
      const fake = fakeStripe(undefined, [status]);
      assert.deepEqual(await checkout.startCheckout(ME, NOW, fake.api), { ok: false, reason: "already_subscribed" }, status);
      assert.equal(fake.sessions.length, 0, status);
    }
  });
  it("fails quietly when Stripe gives no address or throws", async () => {
    turnOn();
    state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }];
    assert.deepEqual(await checkout.startCheckout(ME, NOW, fakeStripe(null).api), { ok: false, reason: "failed" });
    const quiet = mock.method(console, "error", () => undefined);
    const boom = fakeStripe();
    boom.api.checkout.sessions.create = async () => { throw new Error("stripe down"); };
    assert.deepEqual(await checkout.startCheckout(ME, NOW, boom.api), { ok: false, reason: "failed" });
    quiet.mock.restore();
  });
});

describe("startPortal", () => {
  it("uses only the stored customer of the interpreter asking", async () => {
    turnOn();
    state.rows[SUBS] = [row({ stripeCustomerId: "cus_mine" })];
    const fake = fakeStripe();
    assert.deepEqual(await checkout.startPortal(ME, fake.api), { ok: true, url: "https://portal.test/p" });
    assert.equal(fake.portals[0].customer, "cus_mine");
    assert.equal(fake.portals[0].return_url, "https://example.test/upgrade");
    const sent = state.wheres.find((w) => w.table === SUBS);
    assert.ok(sent);
  });
  it("has no account to manage before a first Checkout, and is off when Pro is off", async () => {
    turnOn();
    assert.deepEqual(await checkout.startPortal(ME, fakeStripe().api), { ok: false, reason: "no_account" });
    delete process.env.STRIPE_PRICE_ID;
    assert.deepEqual(await checkout.startPortal(ME, fakeStripe().api), { ok: false, reason: "off" });
  });
});

describe("the routes", () => {
  it("answer POST only and refuse a signed-out caller", async () => {
    for (const path of ["checkout", "portal"]) {
      const route = (await import(`@/app/api/subscription/${path}/route`)) as Record<string, unknown>;
      assert.equal(typeof route.POST, "function");
      assert.equal("GET" in route, false, `${path} has no GET`);
      state.session = null;
      const r = await (route.POST as (req: Request) => Promise<Response>)(new Request(`http://localhost/api/subscription/${path}`, { method: "POST" }));
      assert.equal(r.status, 401, path);
      assert.equal(r.headers.get("cache-control"), "no-store");
    }
  });
  it("say 404 when Pro is not switched on", async () => {
    state.session = interpreter(ME);
    for (const path of ["checkout", "portal"]) {
      const route = (await import(`@/app/api/subscription/${path}/route`)) as { POST: (req: Request) => Promise<Response> };
      const r = await route.POST(new Request(`http://localhost/api/subscription/${path}`, { method: "POST" }));
      assert.equal(r.status, 404, path);
    }
  });
});
