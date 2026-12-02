import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { offerAnswerColumns, parseAcceptAnswers } from "@/lib/acceptAnswers";

describe("parseAcceptAnswers when travel time is asked (ODHH in person)", () => {
  it("still requires a yes or no", () => {
    assert.equal(parseAcceptAnswers({}, { askTravel: true }).ok, false);
    assert.equal(parseAcceptAnswers({}).ok, false, "asked by default");
  });
  it("still takes yes with a time, and no", () => {
    const yes = parseAcceptAnswers({ travel: "yes", travelHours: "1", travelMinutes: "15" }, { askTravel: true });
    assert.ok(yes.ok && yes.answers.travelRequested === true && yes.answers.travelMinutes === 75);
    const no = parseAcceptAnswers({ travel: "no" }, { askTravel: true });
    assert.ok(no.ok && no.answers.travelRequested === false);
  });
});

describe("parseAcceptAnswers when travel time is not asked (every other job)", () => {
  const opts = { askTravel: false };
  it("accepts with no travel answer at all, and records it as not asked", () => {
    const parsed = parseAcceptAnswers({ availabilityNote: "10-11 only" }, opts);
    assert.ok(parsed.ok);
    assert.equal(parsed.answers.travelRequested, null);
    assert.equal(parsed.answers.travelMinutes, 0);
    assert.equal(parsed.answers.availabilityNote, "10-11 only");
  });
  it("drops a forged or stale yes instead of saving it or refusing the accept", () => {
    const parsed = parseAcceptAnswers({ travel: "yes", travelHours: "2", travelMinutes: "30" }, opts);
    assert.ok(parsed.ok);
    assert.equal(parsed.answers.travelRequested, null);
    assert.equal(parsed.answers.travelMinutes, 0);
  });
  it("does not trip over a bad travel number that will be dropped anyway", () => {
    assert.ok(parseAcceptAnswers({ travel: "yes", travelHours: "abc", travelMinutes: "99" }, opts).ok);
  });
  it("still checks the availability note", () => {
    assert.equal(parseAcceptAnswers({ availabilityNote: "x".repeat(501) }, opts).ok, false);
  });
  it("saves NULL travel columns (the 'not asked' state the staff views already understand)", () => {
    const parsed = parseAcceptAnswers({ travel: "yes", travelHours: "1" }, opts);
    assert.ok(parsed.ok);
    assert.deepEqual(offerAnswerColumns(parsed.answers), { travelRequested: null, travelMinutes: null, availabilityNote: null });
  });
});
