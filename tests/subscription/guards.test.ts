import { after, before, beforeEach, afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, interpreter, reset, state } from "../availability/harness";

/** The ten write actions of the six Pro features refuse a lapsed interpreter; reads, deletes and revokes never do. */

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const ID = "6908c616-3ea4-477d-ad5c-b0b0cdf643b3";
const KEYS = ["PRO_ROLLOUT_AT", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PRICE_ID"] as const;
const turnOn = (rollout: string): void => {
  process.env.PRO_ROLLOUT_AT = rollout;
  process.env.STRIPE_SECRET_KEY = "sk_test_x";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
  process.env.STRIPE_PRICE_ID = "price_x";
};
const lapsed = (): void => { turnOn("2025-01-01T00:00:00Z"); state.rows.interpreters = [{ createdAt: new Date("2024-06-01T00:00:00Z") }]; };
const inTrial = (): void => { turnOn("2025-01-01T00:00:00Z"); state.rows.interpreter_subscriptions = [{ stripeStatus: "trialing", currentPeriodEnd: new Date(Date.now() + 7 * 86_400_000), cancelAtPeriodEnd: false, pastDueSince: null }]; };

type Call = () => Promise<unknown>;
const NONE = {} as never;
const writes = async (): Promise<[string, Call][]> => {
  const personal = await import("@/app/actions/personalJobs");
  const expenses = await import("@/app/actions/expenses");
  const glossary = await import("@/app/actions/glossary");
  const ceu = await import("@/app/actions/ceu");
  const feed = await import("@/app/actions/calendarFeed");
  const share = await import("@/app/actions/availabilityShare");
  return [
    ["savePersonalJob", () => personal.savePersonalJob(NONE)],
    ["saveExpense", () => expenses.saveExpense(NONE)],
    ["saveGlossaryTerm", () => glossary.saveGlossaryTerm(NONE)],
    ["importGlossaryCsv", () => glossary.importGlossaryCsv("term,rendering")],
    ["saveCycle", () => ceu.saveCycle(NONE)],
    ["saveEntry", () => ceu.saveEntry(NONE)],
    ["createCalendarFeed", () => feed.createCalendarFeed("busy")],
    ["rotateCalendarFeed", () => feed.rotateCalendarFeed()],
    ["setCalendarFeedDetail", () => feed.setCalendarFeedDetail("busy")],
    ["createShareLink", () => share.createShareLink({ label: "x", days: 7 })],
  ];
};
const allowed = async (): Promise<[string, Call][]> => {
  const personal = await import("@/app/actions/personalJobs");
  const expenses = await import("@/app/actions/expenses");
  const glossary = await import("@/app/actions/glossary");
  const ceu = await import("@/app/actions/ceu");
  const feed = await import("@/app/actions/calendarFeed");
  const share = await import("@/app/actions/availabilityShare");
  return [
    ["deletePersonalJob", () => personal.deletePersonalJob(ID)],
    ["deleteExpense", () => expenses.deleteExpense(ID)],
    ["deleteGlossaryTerm", () => glossary.deleteGlossaryTerm(ID)],
    ["deleteCycle", () => ceu.deleteCycle(ID)],
    ["deleteEntry", () => ceu.deleteEntry(ID)],
    ["revokeCalendarFeed", () => feed.revokeCalendarFeed()],
    ["revokeShareLink", () => share.revokeShareLink({ linkId: ID })],
  ];
};
const errorOf = (result: unknown): string | undefined => (result as { error?: string } | null)?.error;

let LOCK: string;
before(async () => {
  await install();
  LOCK = (await import("@/lib/subscription/copy")).PRO_LOCK_MESSAGE;
});
beforeEach(() => { reset(); state.session = interpreter(ME); for (const k of KEYS) delete process.env[k]; });
afterEach(() => { for (const k of KEYS) delete process.env[k]; });
after(() => reset());

describe("a lapsed interpreter", () => {
  it("is refused by all ten write actions, and nothing is written", async () => {
    for (const [name, call] of await writes()) {
      reset(); state.session = interpreter(ME); lapsed();
      const result = (await call()) as { success?: boolean };
      assert.equal(result.success, false, name);
      assert.equal(errorOf(result), LOCK, name);
      assert.equal(state.inserted.length + state.updated.length, 0, `${name} wrote nothing`);
    }
  });
  it("can still delete and revoke their own records", async () => {
    for (const [name, call] of await allowed()) {
      reset(); state.session = interpreter(ME); lapsed();
      assert.notEqual(errorOf(await call()), LOCK, name);
    }
  });
});

describe("an interpreter in the trial", () => {
  it("gets past the guard on every write action (any other answer is the form's own checks)", async () => {
    for (const [name, call] of await writes()) {
      reset(); state.session = interpreter(ME); inTrial();
      assert.notEqual(errorOf(await call()), LOCK, name);
    }
  });
});

describe("with Pro not switched on", () => {
  it("no write action reads the subscription table", async () => {
    for (const [, call] of await writes()) await call();
    assert.equal(state.selects.some((s) => s.table === "interpreter_subscriptions"), false);
  });
});

describe("getMyProView", () => {
  it("answers for the signed-in interpreter, and is open for anyone else", async () => {
    const { getMyProView } = await import("@/app/actions/subscription");
    lapsed();
    const view = await getMyProView();
    assert.deepEqual([view.enforced, view.canUsePro], [true, false]);
    state.session = null;
    assert.deepEqual(await getMyProView(), { enforced: false, canUsePro: true, state: "off", trialDaysLeft: null, periodEnd: null, trialUsed: false });
  });
});
