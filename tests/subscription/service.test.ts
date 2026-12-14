import { after, afterEach, before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";
import type * as Service from "@/lib/subscription/service";

/** The service reads the two facts and answers; any trouble reading means open, never locked. */

let service: typeof Service;
let copy: typeof import("@/lib/subscription/copy");
before(async () => {
  await install();
  service = await import("@/lib/subscription/service");
  copy = await import("@/lib/subscription/copy");
});
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"] as const;
const turnOn = (rollout: string): void => {
  process.env.PRO_ROLLOUT_AT = rollout;
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
  process.env.STRIPE_PRICE_ID = "price_x";
};
beforeEach(() => { reset(); for (const k of KEYS) delete process.env[k]; });
afterEach(() => { for (const k of KEYS) delete process.env[k]; mock.restoreAll(); });
after(() => reset());

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const SUBS = "interpreter_subscriptions";
const login = (iso: string): void => { state.rows.interpreters = [{ createdAt: new Date(iso) }]; };

describe("when Pro is not switched on", () => {
  it("everyone is open and nothing is read", async () => {
    const e = await service.getInterpreterEntitlement(ME);
    assert.deepEqual([e.canUsePro, e.state], [true, "off"]);
    assert.equal(state.selects.length, 0);
    assert.equal(await service.proLockMessage(ME), null);
    assert.equal((await service.getProView(ME)).enforced, false);
  });
});

describe("when Pro is switched on", () => {
  it("an old login with no subscription row is free and gets the lock message", async () => {
    turnOn("2026-01-01T00:00:00Z");
    login("2025-06-01T00:00:00Z");
    const now = new Date("2026-06-01T00:00:00Z");
    assert.equal((await service.getInterpreterEntitlement(ME, now)).state, "free");
    assert.equal(await service.proLockMessage(ME), copy.PRO_LOCK_MESSAGE);
    const view = await service.getProView(ME, now);
    assert.deepEqual([view.enforced, view.canUsePro, view.state], [true, false, "free"]);
  });
  it("a brand-new login gets no automatic trial: free and locked until they start Stripe's", async () => {
    turnOn("2026-01-01T00:00:00Z");
    login("2026-06-01T00:00:00Z");
    const e = await service.getInterpreterEntitlement(ME, new Date("2026-06-01T00:01:00Z"));
    assert.deepEqual([e.state, e.canUsePro], ["free", false]);
  });
  it("a Stripe trial row is trialing and not locked", async () => {
    turnOn("2026-01-01T00:00:00Z");
    state.rows[SUBS] = [{ stripeStatus: "trialing", currentPeriodEnd: new Date("2026-06-15T00:00:00Z"), cancelAtPeriodEnd: false, pastDueSince: null }];
    const e = await service.getInterpreterEntitlement(ME, new Date("2026-06-02T00:00:00Z"));
    assert.deepEqual([e.state, e.canUsePro], ["trialing", true]);
    assert.equal(await service.proLockMessage(ME), null);
  });
  it("an active subscription row has Pro after the trial", async () => {
    turnOn("2026-01-01T00:00:00Z");
    login("2025-06-01T00:00:00Z");
    state.rows[SUBS] = [{ stripeStatus: "active", currentPeriodEnd: new Date("2027-01-01T00:00:00Z"), cancelAtPeriodEnd: false, pastDueSince: null }];
    const e = await service.getInterpreterEntitlement(ME, new Date("2026-06-01T00:00:00Z"));
    assert.deepEqual([e.state, e.canUsePro], ["active", true]);
    assert.equal(await service.proLockMessage(ME), null);
  });
});

describe("failing open", () => {
  it("a database without the subscriptions table is OPEN, as the spec says: nobody can pay yet, so nobody is locked out", async () => {
    turnOn("2026-01-01T00:00:00Z");
    login("2025-06-01T00:00:00Z");
    state.errors[SUBS] = Object.assign(new Error("relation does not exist"), { code: "42P01" });
    const log = mock.method(console, "error", () => undefined);
    const old = await service.getInterpreterEntitlement(ME, new Date("2026-06-01T00:00:00Z"));
    assert.deepEqual([old.canUsePro, old.state], [true, "off"], "a trial long over, and still open");
    assert.equal(await service.proLockMessage(ME), null);
    assert.equal(log.mock.calls.length, 0, "a missing table is expected before the migration, so it is not logged as an error");
  });
  it("any other read error opens, and logs once without the id", async () => {
    turnOn("2026-01-01T00:00:00Z");
    state.failAlways.add(SUBS);
    const log = mock.method(console, "error", () => undefined);
    const e = await service.getInterpreterEntitlement(ME, new Date("2026-06-01T00:00:00Z"));
    assert.deepEqual([e.canUsePro, e.state], [true, "off"]);
    assert.equal(await service.proLockMessage(ME), null);
    assert.ok(log.mock.calls.length >= 1);
    for (const call of log.mock.calls) assert.equal(call.arguments.map(String).join(" ").includes(ME), false);
  });
});
