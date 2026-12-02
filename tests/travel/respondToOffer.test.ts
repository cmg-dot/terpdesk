import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, interpreter, reset, state } from "../availability/harness";

/**
 * The accept path's travel-time gate, against the stub database (tests/availability/harness.ts). The transaction is replaced by a marker, so
 * "reaches the transaction" means "the answers were accepted and the booking would go ahead".
 */

type Respond = (id: string, response: "accept", answers?: Record<string, string>) => Promise<{ success: boolean; error?: string }>;
let respond: Respond;
let restore: () => void;

before(async () => {
  await install();
  respond = (await import("@/app/actions/respondToOffer") as { respondToOffer: Respond }).respondToOffer;
  const { db } = await import("@/db");
  const fake = db as unknown as { transaction: unknown };
  const real = fake.transaction;
  fake.transaction = async () => { throw new Error("REACHED_TRANSACTION"); };
  restore = () => { fake.transaction = real; };
});
beforeEach(reset);
process.on("exit", () => restore?.());

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const REQ = "6908c616-3ea4-477d-ad5c-b0b0cdf643b3";
const START = "2099-01-05T17:00:00.000Z";
const END = "2099-01-05T18:00:00.000Z";

const setup = (program: string, format: string): void => {
  state.session = interpreter(ME);
  state.rows.offers = [{ id: "offer-1", interpreterId: ME, requestId: REQ, status: "pending", expiresAt: new Date("2099-01-01") }];
  state.rows.requests = [{ id: REQ, status: "draft", createdAt: new Date(START), data: { startsAt: START, endsAt: END, intake: { program }, details: { format } } }];
};
const outcome = async (answers?: Record<string, string>): Promise<string> => {
  try {
    const result = await respond("offer-1", "accept", answers);
    return result.success ? "booked" : result.error ?? "refused";
  } catch (err) {
    return err instanceof Error && err.message === "REACHED_TRANSACTION" ? "reached" : `threw: ${String(err)}`;
  }
};
const ASK = "Please answer whether you need travel time.";

describe("respondToOffer and the travel-time question", () => {
  it("ODHH + in person: the answer is required, and a yes or no goes on to book", async () => {
    setup("WA ODHH", "In person");
    assert.equal(await outcome({}), ASK);
    assert.ok(!state.ops.some((op) => op.startsWith("update:")), "nothing written");
    assert.equal(await outcome({ travel: "yes", travelHours: "0", travelMinutes: "30" }), "reached");
    assert.equal(await outcome({ travel: "no" }), "reached");
  });
  it("ODHH + hybrid asks too", async () => {
    setup("WA ODHH", "Hybrid — in person and virtual");
    assert.equal(await outcome({}), ASK);
  });
  for (const [program, format] of [["WA ODHH", "Virtual"], ["General", "In person"], ["General", "Virtual"], ["WA Apple Health", "In person"]] as const) {
    it(`${program} + ${format}: no answer is needed, a forged yes is ignored, and the accept goes on`, async () => {
      setup(program, format);
      assert.equal(await outcome({}), "reached");
      assert.equal(await outcome({ travel: "yes", travelHours: "9", travelMinutes: "99" }), "reached");
    });
  }
});
