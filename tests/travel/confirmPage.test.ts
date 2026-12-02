import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";
import { renderOfferConfirmPage } from "@/lib/offerConfirmPage";
import { summarizeJob } from "@/lib/jobSummary";
import { offerPlaceOf } from "@/lib/offerPlace";

/** The email link's Accept page and POST: the travel question is on the page, and required by the server, only for ODHH in person or hybrid. */

const REQ = "6908c616-3ea4-477d-ad5c-b0b0cdf643b3";
const row = (program: string, format: string) => ({
  id: REQ,
  title: "Capitol Clinic",
  createdAt: new Date("2026-11-26T18:00:00Z"),
  data: {
    intake: { program, odhhSrn: "202787900" },
    requester: { org: "Capitol Clinic" },
    details: { format, timeZone: "America/Los_Angeles", startTime: "10:00 AM", endTime: "11:30 AM" },
    schedule: { startsAt: "2026-11-26T18:00:00.000Z", endsAt: "2026-11-26T19:30:00.000Z" },
  },
});
const page = (program: string, format: string): Promise<string> => {
  const r = row(program, format);
  return renderOfferConfirmPage({ token: "t.o.k", action: "accept", summary: { ...summarizeJob(r), offerPlace: offerPlaceOf(r) }, expiresAt: new Date("2026-11-25T17:00:00Z") }).text();
};
const asks = (html: string): boolean => html.includes("Do you need travel time?");

describe("the confirm page", () => {
  it("asks for ODHH + in person and ODHH + hybrid, and requires the choice", async () => {
    for (const format of ["In person", "Hybrid — in person and virtual"]) {
      const html = await page("WA ODHH", format);
      assert.ok(asks(html) && html.includes('name="travel" value="yes" required'), format);
    }
  });
  it("does not ask for the other three combinations, nor for Apple Health", async () => {
    for (const [program, format] of [["WA ODHH", "Virtual"], ["General", "In person"], ["General", "Virtual"], ["WA Apple Health", "In person"]]) {
      const html = await page(program, format);
      assert.ok(!/travel/i.test(html), `${program} + ${format}`);
      assert.ok(html.includes("Availability note") && html.includes("Yes, accept this job"), "the rest of the page is unchanged");
    }
  });
  it("summarizeJob says the same thing the page does", () => {
    assert.equal(summarizeJob(row("WA ODHH", "In person")).travelEligible, true);
    assert.equal(summarizeJob(row("WA ODHH", "Virtual")).travelEligible, false);
  });
});

describe("the link's POST", () => {
  let readAcceptAnswers: (form: FormData, askTravel: boolean) => { ok: boolean; answers?: { travelRequested: boolean | null }; error?: string };
  let travelAskedFor: (token: string | null) => Promise<boolean>;
  let tokenFor: (requestId: string) => string;
  before(async () => {
    process.env.JWT_SECRET = "test-secret-for-travel-tests-only-0123456789";
    await install();
    const mod = await import("@/lib/offerLinkAnswers");
    readAcceptAnswers = mod.readAcceptAnswers as typeof readAcceptAnswers;
    travelAskedFor = mod.travelAskedFor;
    const { generateOfferToken } = await import("@/lib/jwt");
    tokenFor = (requestId) => generateOfferToken({ interpreterId: "11111111-1111-4111-8111-111111111111", requestId }, 600);
  });
  beforeEach(reset);
  const form = (fields: Record<string, string>): FormData => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.set(k, v);
    return f;
  };

  it("needs the answer when travel is asked, and ignores a forged one when it is not", () => {
    assert.equal(readAcceptAnswers(form({}), true).ok, false);
    assert.equal(readAcceptAnswers(form({ travel: "no" }), true).ok, true);
    const forged = readAcceptAnswers(form({ travel: "yes", travelHours: "3" }), false);
    assert.ok(forged.ok && forged.answers?.travelRequested === null);
  });
  it("decides from the job behind the token, for each of the four combinations", async () => {
    const cases: [string, string, boolean][] = [["WA ODHH", "In person", true], ["WA ODHH", "Virtual", false], ["General", "In person", false], ["General", "Virtual", false]];
    for (const [program, format, expected] of cases) {
      reset();
      state.rows.requests = [row(program, format)];
      assert.equal(await travelAskedFor(tokenFor(REQ)), expected, `${program} + ${format}`);
    }
  });
  it("asks nothing for a bad token or a missing job (the route then shows its expired card)", async () => {
    assert.equal(await travelAskedFor(null), false);
    assert.equal(await travelAskedFor("not-a-token"), false);
    state.rows.requests = [];
    assert.equal(await travelAskedFor(tokenFor(REQ)), false);
  });
});
