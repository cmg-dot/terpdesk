import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { readFileSync } from "node:fs";
import { install, reset, state } from "../availability/harness";
import type * as Webhook from "@/lib/subscription/webhook";
import type { WebhookDeps } from "@/lib/subscription/webhook";

/** The Stripe webhook: only a signed event counts, a repeat does nothing, an old event never undoes a newer one, a failure can be retried. */

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const SUBS = "interpreter_subscriptions";
const EVENTS = "stripe_events";
const SECRET = "whsec_test_secret";
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"] as const;
const T0 = 1_800_000_000;

let webhook: typeof Webhook;
let POST: (req: Request) => Promise<Response>;
/** The live Stripe fetch, stood in for: by default the snapshot IS the event's own object, so older tests read as before. */
const same: WebhookDeps = { fetchSubscription: async (sub) => sub };
const apply = (event: Stripe.Event, deps: WebhookDeps = same) => webhook.processStripeEvent(event, deps);
let inTransaction = false;
before(async () => {
  await install();
  const { db } = await import("@/db");
  // A stand-in for a real transaction: what the callback inserted is forgotten again if it throws, as a rollback would do.
  (db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).transaction = async (fn) => {
    const inserted = state.inserted.length;
    const updated = state.updated.length;
    inTransaction = true;
    try {
      return await fn(db);
    } catch (err) {
      state.inserted.length = inserted;
      state.updated.length = updated;
      throw err;
    } finally {
      inTransaction = false;
    }
  };
  webhook = await import("@/lib/subscription/webhook");
  const { handleStripeWebhook } = await import("@/lib/subscription/webhookRoute");
  POST = (req) => handleStripeWebhook(req, same);
});
beforeEach(() => {
  reset();
  for (const k of KEYS) delete process.env[k];
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.STRIPE_WEBHOOK_SECRET = SECRET;
});
afterEach(() => { for (const k of KEYS) delete process.env[k]; mock.restoreAll(); });
after(() => reset());

const row = (over: Record<string, unknown> = {}) => ({
  interpreterId: ME, stripeCustomerId: "cus_1", stripeSubscriptionId: null, stripeStatus: "none", currentPeriodEnd: null,
  cancelAtPeriodEnd: false, pastDueSince: null, stripeEventAt: null, ...over,
});
const found = (over: Record<string, unknown> = {}): void => { state.rows[SUBS] = [row(over)]; state.returning[SUBS] = [{ interpreterId: ME }]; };
const subEvent = (id: string, type: string, created: number, over: Record<string, unknown> = {}): Stripe.Event =>
  ({
    id, type, created,
    data: { object: { id: "sub_1", object: "subscription", customer: "cus_1", status: "active", cancel_at_period_end: false, items: { data: [{ current_period_end: T0 + 86_400 }] }, ...over } },
  }) as unknown as Stripe.Event;
const completed = (over: Record<string, unknown> = {}): Stripe.Event =>
  ({ id: "evt_done", type: "checkout.session.completed", created: T0, data: { object: { id: "cs_1", object: "checkout.session", customer: "cus_1", subscription: "sub_1", client_reference_id: ME, ...over } } }) as unknown as Stripe.Event;
/** The last subscription write (the event-type label on stripe_events, written after the transaction, is not one). */
const lastSet = (): Record<string, unknown> => state.updated.filter((u) => u.table !== EVENTS).at(-1)?.set as Record<string, unknown>;

describe("the event type label (0025, for the platform panel)", () => {
  it("an applied event is labelled with its type after it is applied; a repeat is not labelled again", async () => {
    found();
    state.returning[EVENTS] = [{ eventId: "evt_label" }];
    assert.equal(await apply(subEvent("evt_label", "customer.subscription.updated", T0)), "applied");
    const labels = state.updated.filter((u) => u.table === EVENTS);
    assert.deepEqual(labels.map((u) => u.set), [{ eventType: "customer.subscription.updated" }]);
    assert.ok(state.ops.lastIndexOf(`update:${EVENTS}`) > state.ops.lastIndexOf(`update:${SUBS}`), "after the subscription write");
    reset();
    found();
    state.returning[EVENTS] = [];
    assert.equal(await apply(subEvent("evt_label", "customer.subscription.updated", T0)), "duplicate");
    assert.equal(state.updated.filter((u) => u.table === EVENTS).length, 0);
  });
});

describe("processStripeEvent", () => {
  it("applies a subscription event once: status, period end, cancel flag, subscription id and event time", async () => {
    found();
    assert.equal(await apply(subEvent("evt_1", "customer.subscription.updated", T0, { cancel_at_period_end: true })), "applied");
    const set = lastSet();
    assert.equal(set.stripeStatus, "active");
    assert.equal(set.stripeSubscriptionId, "sub_1");
    assert.equal(set.cancelAtPeriodEnd, true);
    assert.equal((set.currentPeriodEnd as Date).getTime(), (T0 + 86_400) * 1000);
    assert.equal((set.stripeEventAt as Date).getTime(), T0 * 1000);
    assert.equal(set.pastDueSince, null);
    assert.equal(state.inserted.filter((i) => i.table === EVENTS).length, 1);
  });
  it("claims the event and applies it inside one transaction", async () => {
    found();
    const seen: boolean[] = [];
    const { db } = await import("@/db");
    const real = db.insert.bind(db);
    mock.method(db, "insert", (t: Parameters<typeof real>[0]) => { seen.push(inTransaction); return real(t); });
    await apply(subEvent("evt_tx", "customer.subscription.updated", T0));
    assert.ok(seen.length >= 1 && seen.every(Boolean), "every write was inside the transaction");
    assert.ok(state.updated.length >= 1);
  });
  it("answers duplicate, and writes nothing, for an event id already applied", async () => {
    found();
    state.returning[EVENTS] = [];
    assert.equal(await apply(subEvent("evt_1", "customer.subscription.updated", T0)), "duplicate");
    assert.equal(state.updated.length, 0);
  });
  it("ignores an event older than the one already applied", async () => {
    found({ stripeEventAt: new Date((T0 + 100) * 1000), stripeStatus: "canceled" });
    assert.equal(await apply(subEvent("evt_old", "customer.subscription.updated", T0)), "ignored");
    assert.equal(state.updated.length, 0);
  });
  it("applies an event with the same time as the one stored", async () => {
    found({ stripeEventAt: new Date(T0 * 1000) });
    assert.equal(await apply(subEvent("evt_same", "customer.subscription.updated", T0)), "applied");
  });
  it("starts the past-due clock once, keeps it, and clears it when payment recovers", async () => {
    found();
    await apply(subEvent("evt_pd", "customer.subscription.updated", T0, { status: "past_due" }));
    assert.equal((lastSet().pastDueSince as Date).getTime(), T0 * 1000);
    reset(); found({ stripeStatus: "past_due", pastDueSince: new Date((T0 - 5 * 86_400) * 1000) });
    await apply(subEvent("evt_pd2", "customer.subscription.updated", T0, { status: "past_due" }));
    assert.equal((lastSet().pastDueSince as Date).getTime(), (T0 - 5 * 86_400) * 1000);
    reset(); found({ stripeStatus: "past_due", pastDueSince: new Date((T0 - 5 * 86_400) * 1000) });
    await apply(subEvent("evt_ok", "customer.subscription.updated", T0, { status: "active" }));
    assert.equal(lastSet().pastDueSince, null);
  });
  it("records a deletion as canceled", async () => {
    found({ stripeStatus: "active" });
    assert.equal(await apply(subEvent("evt_del", "customer.subscription.deleted", T0, { status: "canceled" })), "applied");
    assert.equal(lastSet().stripeStatus, "canceled");
  });
  it("stores the subscription id from a completed Checkout for the right customer only", async () => {
    found();
    assert.equal(await apply(completed()), "applied");
    assert.equal(lastSet().stripeSubscriptionId, "sub_1");
    assert.equal("stripeEventAt" in lastSet(), false, "a completed Checkout never moves the event clock");
    for (const over of [{ customer: "cus_other" }, { client_reference_id: "not-a-uuid" }, { subscription: null }]) {
      reset(); found();
      assert.equal(await apply(completed(over)), "ignored", JSON.stringify(over));
      assert.equal(state.updated.length, 0);
    }
  });
  it("ignores an unknown customer, and every event type it does not act on, but still records the id", async () => {
    state.rows[SUBS] = [];
    assert.equal(await apply(subEvent("evt_x", "customer.subscription.updated", T0)), "ignored");
    for (const type of ["invoice.paid", "invoice.payment_failed", "charge.refunded"]) {
      reset(); found();
      assert.equal(await apply({ id: `evt_${type}`, type, created: T0, data: { object: {} } } as unknown as Stripe.Event), "ignored", type);
      assert.equal(state.inserted.filter((i) => i.table === EVENTS).length, 1, type);
      assert.equal(state.updated.length, 0);
    }
  });
  it("a failed apply rolls the claim back, so the retry applies", async () => {
    found();
    state.writeErrors[SUBS] = new Error("write failed");
    await assert.rejects(apply(subEvent("evt_retry", "customer.subscription.updated", T0)), /write failed/);
    assert.equal(state.inserted.filter((i) => i.table === EVENTS).length, 0, "the claim was rolled back");
    delete state.writeErrors[SUBS];
    assert.equal(await apply(subEvent("evt_retry", "customer.subscription.updated", T0)), "applied");
  });
});

describe("POST /api/webhooks/stripe", () => {
  const signed = (event: Stripe.Event, secret = SECRET): Request => {
    const payload = JSON.stringify(event);
    const header = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload, secret });
    return new Request("http://localhost/api/webhooks/stripe", { method: "POST", body: payload, headers: { "stripe-signature": header } });
  };
  it("applies a correctly signed event and answers 200", async () => {
    found();
    const r = await POST(signed(subEvent("evt_route", "customer.subscription.updated", T0)));
    assert.equal(r.status, 200);
    assert.ok(state.updated.length >= 1);
  });
  it("answers 400 and writes nothing for a bad signature or no signature", async () => {
    found();
    assert.equal((await POST(signed(subEvent("evt_a", "customer.subscription.updated", T0), "whsec_wrong"))).status, 400);
    const unsigned = new Request("http://localhost/api/webhooks/stripe", { method: "POST", body: "{}" });
    assert.equal((await POST(unsigned)).status, 400);
    assert.equal(state.inserted.length + state.updated.length, 0);
  });
  it("fails closed with 500 when the secret is not set", async () => {
    found();
    delete process.env.STRIPE_WEBHOOK_SECRET;
    assert.equal((await POST(signed(subEvent("evt_b", "customer.subscription.updated", T0)))).status, 500);
    assert.equal(state.inserted.length + state.updated.length, 0);
  });
  it("answers 500 when applying fails, so Stripe retries", async () => {
    found();
    state.writeErrors[SUBS] = new Error("write failed");
    mock.method(console, "error", () => undefined);
    assert.equal((await POST(signed(subEvent("evt_c", "customer.subscription.updated", T0)))).status, 500);
  });
  it("logs the event id and type only", async () => {
    found();
    const log = mock.method(console, "log", () => undefined);
    const err = mock.method(console, "error", () => undefined);
    await POST(signed(subEvent("evt_log", "customer.subscription.updated", T0)));
    const text = [...log.mock.calls, ...err.mock.calls].map((c) => c.arguments.map(String).join(" ")).join("\n");
    assert.equal(text.includes("cus_1") || text.includes(ME), false);
  });
});

describe("a second subscription on the same customer (review finding 1)", () => {
  it("ignores an event for a subscription other than the one stored while that one is live", async () => {
    found({ stripeSubscriptionId: "sub_B", stripeStatus: "active" });
    assert.equal(await apply(subEvent("evt_a", "customer.subscription.updated", T0, { id: "sub_A", status: "canceled" })), "ignored");
    assert.equal(state.updated.length, 0);
    assert.equal(await apply(subEvent("evt_a2", "customer.subscription.updated", T0 + 1, { id: "sub_A", status: "past_due" })), "ignored");
    assert.equal(state.updated.length, 0);
  });
  it("takes over a new subscription once the stored one is terminal, but never a dead one", async () => {
    found({ stripeSubscriptionId: "sub_A", stripeStatus: "canceled" });
    assert.equal(await apply(subEvent("evt_b", "customer.subscription.created", T0, { id: "sub_B", status: "active" })), "applied");
    assert.equal(lastSet().stripeSubscriptionId, "sub_B");
    reset(); found({ stripeSubscriptionId: "sub_A", stripeStatus: "canceled" });
    assert.equal(await apply(subEvent("evt_c", "customer.subscription.updated", T0, { id: "sub_B", status: "canceled" })), "ignored");
    assert.equal(state.updated.length, 0);
  });
  it("keeps applying events for the stored subscription itself", async () => {
    found({ stripeSubscriptionId: "sub_A", stripeStatus: "active" });
    assert.equal(await apply(subEvent("evt_d", "customer.subscription.updated", T0, { id: "sub_A", status: "past_due" })), "applied");
  });
  it("a completed Checkout does not replace a live subscription's id, but does replace a terminal one", async () => {
    found({ stripeSubscriptionId: "sub_A", stripeStatus: "past_due" });
    assert.equal(await apply(completed({ subscription: "sub_B" })), "ignored");
    assert.equal(state.updated.length, 0);
    reset(); found({ stripeSubscriptionId: "sub_A", stripeStatus: "canceled" });
    assert.equal(await apply(completed({ subscription: "sub_B" })), "applied");
    assert.equal(lastSet().stripeSubscriptionId, "sub_B");
  });
});

describe("the live subscription, not the event's snapshot (review finding 3)", () => {
  const live = (over: Record<string, unknown>): WebhookDeps => ({ fetchSubscription: async (sub) => ({ ...sub, ...over }) as Stripe.Subscription });
  it("stores what Stripe says now, however stale the event's own copy is", async () => {
    found();
    assert.equal(await apply(subEvent("evt_s1", "customer.subscription.created", T0, { status: "incomplete" }), live({ status: "active" })), "applied");
    assert.equal(lastSet().stripeStatus, "active");
  });
  it("two events from the same second, delivered in the wrong order, both end at the live state", async () => {
    found();
    const now = live({ status: "active", cancel_at_period_end: false });
    await apply(subEvent("evt_s2", "customer.subscription.updated", T0, { status: "active" }), now);
    await apply(subEvent("evt_s3", "customer.subscription.created", T0, { status: "incomplete" }), now);
    assert.equal(lastSet().stripeStatus, "active");
    assert.equal((lastSet().currentPeriodEnd as Date).getTime(), (T0 + 86_400) * 1000);
  });
  it("a subscription that no longer exists is ignored, and the event is not claimed", async () => {
    found();
    assert.equal(await apply(subEvent("evt_s4", "customer.subscription.updated", T0), { fetchSubscription: async () => null }), "ignored");
    assert.equal(state.inserted.length + state.updated.length, 0);
  });
  it("a failed fetch throws, so Stripe retries", async () => {
    found();
    await assert.rejects(apply(subEvent("evt_s5", "customer.subscription.updated", T0), { fetchSubscription: async () => { throw new Error("stripe down"); } }), /stripe down/);
    assert.equal(state.inserted.length, 0);
  });
  it("a deletion uses the event's own object and never asks Stripe", async () => {
    found({ stripeStatus: "active", stripeSubscriptionId: "sub_1" });
    let asked = 0;
    const counting: WebhookDeps = { fetchSubscription: async (sub) => { asked += 1; return sub; } };
    assert.equal(await apply(subEvent("evt_s6", "customer.subscription.deleted", T0, { status: "canceled" }), counting), "applied");
    assert.equal(asked, 0);
  });
  it("the real fetch asks Stripe for the subscription by id and treats resource_missing as gone", async () => {
    const source = readFileSync("src/lib/subscription/webhook.ts", "utf8");
    assert.ok(source.includes("subscriptions.retrieve(") && source.includes("resource_missing"));
  });
});
