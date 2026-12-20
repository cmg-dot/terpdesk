import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, reset, state } from "../availability/harness";
import type { ProView } from "@/lib/subscription/entitlement";

/** getTourContext: is this login new since the tour's release, and may the last step mention Pro. Anything doubtful answers no. */

const ME = "11111111-1111-4111-8111-111111111111";
const view = (enforced: boolean, s: ProView["state"]): ProView => ({ enforced, canUsePro: s !== "free", state: s, trialDaysLeft: null, periodEnd: null, trialUsed: false });

describe("getTourContext", () => {
  let getTourContext: () => Promise<{ newLogin: boolean; proNudge: boolean }>;
  let pro: ProView | Error = view(false, "off");
  before(async () => {
    await install();
    mock.module("@/lib/subscription/service", {
      namedExports: {
        getProView: async () => {
          if (pro instanceof Error) throw pro;
          return pro;
        },
      },
    });
    ({ getTourContext } = await import("@/app/actions/onboardingTour"));
  });
  beforeEach(() => {
    reset();
    pro = view(false, "off");
  });

  it("a new login with Pro off: the tour starts, no Pro line", async () => {
    state.session = interpreter(ME);
    state.rows = { users: [{ createdAt: new Date("2026-12-22T18:00:00Z") }] };
    assert.deepEqual(await getTourContext(), { newLogin: true, proNudge: false });
  });

  it("an older login on the free tier with Pro on: no auto start, the Pro line shows", async () => {
    state.session = interpreter(ME);
    state.rows = { users: [{ createdAt: new Date("2026-11-01T18:00:00Z") }] };
    pro = view(true, "free");
    assert.deepEqual(await getTourContext(), { newLogin: false, proNudge: true });
  });

  it("a Pro read that fails still answers the login's age", async () => {
    state.session = interpreter(ME);
    state.rows = { users: [{ createdAt: new Date("2026-12-22T18:00:00Z") }] };
    pro = new Error("stripe down");
    assert.deepEqual(await getTourContext(), { newLogin: true, proNudge: false });
  });

  it("staff, no session, or a failed read: no and no, and nothing is read for staff", async () => {
    for (const session of [null, agency()]) {
      reset();
      state.session = session;
      assert.deepEqual(await getTourContext(), { newLogin: false, proNudge: false });
      assert.ok(!state.ops.includes("select:users"));
    }
    reset();
    state.session = interpreter(ME);
    state.failAlways.add("users");
    pro = view(true, "free");
    assert.deepEqual(await getTourContext(), { newLogin: false, proNudge: true });
  });
});
