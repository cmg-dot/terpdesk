import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clientRequestedDefault, isClientRequested, matchRequestedInterpreter, withClientRequested } from "@/lib/clientRequested";

/**
 * "Client requested" (owner, Batch 2): the auto-tick only on an exact full-name match; a single first name that fits one roster person is
 * a possible match staff confirm by hand; two people sharing it are never guessed between.
 */

const KIM = { id: "i-kim", name: "Kimberly Page" };
const KIM2 = { id: "i-kim2", name: "Kimberly Ross" };
const LEE = { id: "i-lee", name: "Kim Lee" };

describe("matchRequestedInterpreter", () => {
  it("an exact full name", () => {
    assert.deepEqual(matchRequestedInterpreter([KIM, LEE], "Kimberly Page"), { kind: "exact", id: "i-kim", name: "Kimberly Page" });
  });
  it("a first name alone that fits one person: a possible match", () => {
    assert.deepEqual(matchRequestedInterpreter([KIM, LEE], "Kimberly"), { kind: "possible", id: "i-kim", name: "Kimberly Page" });
    assert.deepEqual(matchRequestedInterpreter([KIM, LEE], " kimberly. "), { kind: "possible", id: "i-kim", name: "Kimberly Page" });
  });
  it("two people with that first name, nobody, or no name: no match", () => {
    assert.equal(matchRequestedInterpreter([KIM, KIM2], "Kimberly"), null);
    assert.equal(matchRequestedInterpreter([KIM, LEE], "Pat"), null);
    assert.equal(matchRequestedInterpreter([KIM], ""), null);
    assert.equal(matchRequestedInterpreter([KIM], null), null);
  });
  it("a full name that is nobody's is not turned into a first-name guess", () => {
    assert.equal(matchRequestedInterpreter([KIM, LEE], "Kimberly Jones"), null);
  });
});

describe("clientRequestedDefault", () => {
  it("ticked only for an exact full-name match", () => {
    assert.equal(clientRequestedDefault("Kimberly Page", "kimberly page"), true);
    assert.equal(clientRequestedDefault("Kimberly", "Kimberly Page"), false);
    assert.equal(clientRequestedDefault("Kimberly Page", "Kim Lee"), false);
    assert.equal(clientRequestedDefault(null, "Kimberly Page"), false);
    assert.equal(clientRequestedDefault("Kimberly Page", ""), false);
  });
});

describe("isClientRequested", () => {
  const data = { clientRequested: { "i-kim": true, "i-lee": "yes" } };
  it("reads the interpreter's own flag only", () => {
    assert.equal(isClientRequested(data, "i-kim"), true);
    assert.equal(isClientRequested(data, "i-lee"), false);
    assert.equal(isClientRequested(data, "i-other"), false);
    assert.equal(isClientRequested(null, "i-kim"), false);
    assert.equal(isClientRequested({ clientRequested: ["i-kim"] }, "i-kim"), false);
  });
});

describe("withClientRequested", () => {
  it("adds, removes, keeps the others and drops junk", () => {
    assert.deepEqual(withClientRequested(undefined, "i-kim", true), { "i-kim": true });
    assert.deepEqual(withClientRequested({ "i-kim": true, "i-lee": true }, "i-kim", false), { "i-lee": true });
    assert.deepEqual(withClientRequested({ "i-lee": true, junk: "x" }, "i-kim", true), { "i-lee": true, "i-kim": true });
    assert.deepEqual(withClientRequested("nonsense", "i-kim", false), {});
  });
});
