import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isTravelTimeEligible } from "@/lib/travelEligibility";

const job = (program: string | undefined, format: string | undefined, extra: Record<string, unknown> = {}) => ({
  data: {
    intake: { ...(program ? { program } : {}), odhhSrn: "202787460" },
    details: { ...(format ? { format } : {}), ...extra },
  },
});

describe("isTravelTimeEligible: the four combinations", () => {
  it("ODHH + in person is allowed", () => assert.equal(isTravelTimeEligible(job("WA ODHH", "In person")), true));
  it("ODHH + virtual is blocked", () => assert.equal(isTravelTimeEligible(job("WA ODHH", "Virtual")), false));
  it("not ODHH + in person is blocked", () => assert.equal(isTravelTimeEligible(job("General", "In person")), false));
  it("not ODHH + virtual is blocked", () => assert.equal(isTravelTimeEligible(job("General", "Virtual")), false));
});

describe("isTravelTimeEligible: program", () => {
  it("accepts the stored code wa_odhh", () => assert.equal(isTravelTimeEligible(job("wa_odhh", "In person")), true));
  it("Apple Health never qualifies, even with an SRN", () => {
    assert.equal(isTravelTimeEligible(job("WA Apple Health", "In person")), false);
    assert.equal(isTravelTimeEligible(job("wa_apple_health", "In person")), false);
  });
  it("an SRN without an ODHH program does not qualify", () => assert.equal(isTravelTimeEligible(job(undefined, "In person")), false));
  it("an ODHH job without an SRN still qualifies (staff-typed jobs may not have one yet)", () => {
    assert.equal(isTravelTimeEligible({ data: { intake: { program: "WA ODHH", odhhSrn: "   " }, details: { format: "In person" } } }), true);
    assert.equal(isTravelTimeEligible({ data: { intake: { program: "WA ODHH" }, details: { format: "In person" } } }), true);
  });
});

describe("isTravelTimeEligible: modality", () => {
  it("hybrid qualifies, with or without a meeting link", () => {
    assert.equal(isTravelTimeEligible(job("WA ODHH", "Hybrid — in person and virtual")), true);
    assert.equal(isTravelTimeEligible(job("WA ODHH", "Hybrid — in person and virtual", { meetingLink: "https://zoom.us/j/1" })), true);
  });
  it("an in-person job that carries a meeting link is treated as online", () => {
    assert.equal(isTravelTimeEligible(job("WA ODHH", "In person", { meetingLink: "https://zoom.us/j/1" })), false);
    assert.equal(isTravelTimeEligible(job("WA ODHH", "In-person", { virtualLink: "https://teams.microsoft.com/x" })), false);
  });
  it("a virtual job stays blocked whatever else it has", () => {
    assert.equal(isTravelTimeEligible(job("WA ODHH", "Virtual", { address: "1 Main St", room: "4" })), false);
  });
  it("the editable label wins over a stale parser code", () => {
    assert.equal(isTravelTimeEligible(job("WA ODHH", "In person", { formatCode: "virtual" })), true);
    assert.equal(isTravelTimeEligible(job("WA ODHH", "Virtual", { formatCode: "in_person" })), false);
  });
  it("falls back to the parser's code when there is no label", () => {
    assert.equal(isTravelTimeEligible(job("WA ODHH", undefined, { formatCode: "in_person" })), true);
    assert.equal(isTravelTimeEligible(job("WA ODHH", undefined, { formatCode: "hybrid" })), true);
    assert.equal(isTravelTimeEligible(job("WA ODHH", undefined, { formatCode: "virtual" })), false);
  });
  it("a job with no format at all fails closed", () => assert.equal(isTravelTimeEligible(job("WA ODHH", undefined)), false));
  it("ignores case and surrounding spaces", () => assert.equal(isTravelTimeEligible(job(" WA ODHH ".trim(), "  IN PERSON ")), true));
});

describe("isTravelTimeEligible: missing data", () => {
  it("never throws and never allows", () => {
    for (const bad of [undefined, null, {}, { data: null }, { data: "x" }, { data: { intake: null } }]) {
      assert.equal(isTravelTimeEligible(bad as never), false);
    }
  });
});

describe("withoutIneligibleTravel", () => {
  it("clears a posted travel window on a job that does not allow it, and keeps everything else", async () => {
    const { withoutIneligibleTravel } = await import("@/lib/travelEligibility");
    const sent = { travelStartTime: "2099-01-05T16:00:00.000Z", travelEndTime: "2099-01-05T17:00:00.000Z", note: "n", breakMinutes: 5 };
    assert.deepEqual(withoutIneligibleTravel(sent, false), { ...sent, travelStartTime: null, travelEndTime: null });
    assert.equal(withoutIneligibleTravel(sent, true), sent, "an eligible job keeps its travel untouched");
    assert.equal(withoutIneligibleTravel(undefined, false), undefined);
  });
});

describe("cancellationIntro", () => {
  it("mentions travel only on a job that allows travel time", async () => {
    const { cancellationIntro } = await import("@/lib/interpreterCancellation");
    assert.match(cancellationIntro(true), /travel you had already started/);
    assert.ok(!/travel/i.test(cancellationIntro(false)));
    assert.match(cancellationIntro(false), /Add a note for the agency\./);
    for (const eligible of [true, false]) assert.match(cancellationIntro(eligible), /no mileage is recorded\.$/);
  });
});
