import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clientRequestedDefault, matchRequestedInterpreter, requestedInterpreterOf } from "@/lib/clientRequested";

/**
 * The name staffing reads for "Requested: …", "Possible match" and the "Client requested" auto-tick. The request form's Preferred interpreter
 * is saved on the requester (data.requester.reqInterpreter); the state form's "Specific interpreter requested" on the intake
 * (data.intake.requestedInterpreter). Editing Preferred interpreter must reach staffing: set, changed, or cleared.
 */

const ROSTER = [
  { id: "i-kim", name: "Kimberly Page" },
  { id: "i-morgan", name: "Morgan Vale" },
];
const saved = (reqInterpreter: unknown, intakeName?: unknown) => ({
  requester: { name: "Clinic", reqInterpreter },
  ...(intakeName === undefined ? {} : { intake: { requestedInterpreter: intakeName } }),
});

describe("requestedInterpreterOf", () => {
  it("initial set: Preferred interpreter drives the hint and the auto-tick", () => {
    const first = saved("Kimberly");
    assert.equal(requestedInterpreterOf(first), "Kimberly");
    assert.deepEqual(matchRequestedInterpreter(ROSTER, requestedInterpreterOf(first)), { kind: "possible", id: "i-kim", name: "Kimberly Page" });
    const full = saved("Kimberly Page");
    assert.equal(clientRequestedDefault(requestedInterpreterOf(full), "Kimberly Page"), true);
  });
  it("changed A -> B: the new name wins, even over an older copy on the intake", () => {
    const changed = saved("Morgan Vale", "Kimberly Page");
    assert.equal(requestedInterpreterOf(changed), "Morgan Vale");
    assert.deepEqual(matchRequestedInterpreter(ROSTER, requestedInterpreterOf(changed)), { kind: "exact", id: "i-morgan", name: "Morgan Vale" });
    assert.equal(clientRequestedDefault(requestedInterpreterOf(changed), "Kimberly Page"), false);
    assert.equal(clientRequestedDefault(requestedInterpreterOf(changed), "Morgan Vale"), true);
  });
  it("cleared: no requested name, no hint, no auto-tick", () => {
    const cleared = saved("   ");
    assert.equal(requestedInterpreterOf(cleared), null);
    assert.equal(matchRequestedInterpreter(ROSTER, requestedInterpreterOf(cleared)), null);
    assert.equal(clientRequestedDefault(requestedInterpreterOf(cleared), "Kimberly Page"), false);
  });
  it("no Preferred interpreter: the state form's Specific interpreter requested still counts", () => {
    assert.equal(requestedInterpreterOf(saved("", "Kimberly Page")), "Kimberly Page");
    assert.equal(requestedInterpreterOf({ intake: { requestedInterpreter: " Kimberly " } }), "Kimberly");
  });
  it("anything that isn't text reads as nothing", () => {
    assert.equal(requestedInterpreterOf(saved(42)), null);
    assert.equal(requestedInterpreterOf(null), null);
    assert.equal(requestedInterpreterOf("nonsense"), null);
  });
});
