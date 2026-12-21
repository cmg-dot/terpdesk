import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { doNotBookOf, requestedInterpreterOf } from "@/lib/clientRequested";
import { splitInterpreterRequest } from "@/lib/interpreterRequestText";

/**
 * "Specific Interpreter Requested" wordings the 2026-12-22 production audit found read as a request for the very person not to book, and
 * "no preference" wordings read as a name. The SRN of each real sample is noted; the people are made up.
 */

const dnb = (text: string) => splitInterpreterRequest(text);

describe("do-not-book wordings from the audit", () => {
  const cases: [string, string][] = [
    ["#202788877, #202788880-882", "Jane Doe not preferred"],
    ["same, with 'is'", "Jane Doe is not preferred"],
    ["same, with a full stop", "Jane Doe not preferred."],
    ["#202788592", "Please do not request Jane Doe"],
    ["#202788592, without please", "Do not request Jane Doe."],
    ["#202788552 (typo)", "Please no not book Jane Doe"],
    ["#202788875 (the state's field cut it short)", "Client has let us know Jane Doe is not"],
  ];
  for (const [srn, text] of cases) {
    it(`"${text}" (${srn}) names Jane Doe not to book, and asks for nobody`, () => {
      assert.deepEqual(dnb(text), { requested: null, doNotBook: ["Jane Doe"] });
    });
  }

  it("the staffing readers follow: no requested name, and the do-not-book warning for that person", () => {
    const data = { intake: { requestedInterpreter: "Jane Doe not preferred" } };
    assert.equal(requestedInterpreterOf(data), null);
    assert.deepEqual(doNotBookOf(data), ["Jane Doe"]);
  });
});

describe("'no preference' wordings are no request at all", () => {
  for (const text of ["No specific interpreter requested", "No specific interpreter requested.", "No preference", "no preference.", "None", "N/A", "No specific interpreter", "No interpreter preference"]) {
    it(`"${text}" asks for nobody and names nobody`, () => {
      assert.deepEqual(dnb(text), { requested: null, doNotBook: [] });
      assert.equal(requestedInterpreterOf({ intake: { requestedInterpreter: text } }), null);
    });
  }
});

describe("wordings that must not change", () => {
  it("a plain name is still a request", () => {
    assert.deepEqual(dnb("Kimberly Page"), { requested: "Kimberly Page", doNotBook: [] });
  });
  it("a request beside a do-not-book keeps both", () => {
    assert.deepEqual(dnb("Kimberly Page, not Jane Doe"), { requested: "Kimberly Page", doNotBook: ["Jane Doe"] });
  });
  it("'No Jane Doe' is still a do-not-book, not 'no preference'", () => {
    assert.deepEqual(dnb("No Jane Doe"), { requested: null, doNotBook: ["Jane Doe"] });
  });
  it("availability notes are left as written (#202788006 is not a do-not-book)", () => {
    assert.equal(dnb("Prefer Jane Doe, not available, any female").doNotBook.length, 0);
  });
});
