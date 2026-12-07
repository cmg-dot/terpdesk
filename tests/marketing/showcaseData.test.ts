import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as data from "@/components/marketing/showcaseData";
import { GALLERY, TOUR } from "@/components/marketing/content";
import { isTravelTimeEligible } from "@/lib/travelEligibility";
import { REAL_NAMES } from "@/lib/marketing/realNames";

/**
 * The words still drawn on the landing page (the forwarded-email picture and the travel-time rule card), the tour's copy and the gallery's:
 * invented data only, and none of the words the page never says. The screenshots are checked at capture time instead (src/lib/marketing/
 * captureChecks.ts, tests/shots), which replaced the strict label-grounding test that guarded the hand-drawn screens.
 */

const strings = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
};
const ALL = [...strings({ ...data }), ...strings(TOUR), ...strings(GALLERY)];
const EM_DASH = String.fromCharCode(0x2014);

describe("the drawn data is only the intake picture and the travel-time rule", () => {
  it("exports exactly INTAKE and ROSTER_RULE", () => assert.deepEqual(Object.keys(data).sort(), ["INTAKE", "ROSTER_RULE"]));
});

describe("the words we never use", () => {
  it("has some copy to check", () => assert.ok(ALL.length > 30, String(ALL.length)));
  for (const [label, pattern] of [
    ["HIPAA compliant", /hipaa[- ]compliant/i],
    ["SOC 2", /soc ?2/i],
    ["zero PHI", /zero phi/i],
    ["a dollar sign or price", /\$|\busd\b|per month|\/mo\b/i],
    ["an em-dash", new RegExp(EM_DASH)],
    ["a guarantee", /guarantee/i],
    ["the word instant", /\binstant/i],
    ["a public link or a board shortcut", /public link|straight onto/i],
  ] as const) {
    it(`has no ${label}`, () => assert.deepEqual(ALL.filter((s) => pattern.test(s)), []));
  }
});

describe("invented data only", () => {
  it("has no name from the leak list", () => {
    assert.deepEqual(ALL.filter((s) => REAL_NAMES.some((n) => new RegExp(String.raw`\b${n}\b`, "i").test(s))), []);
  });
  it("has no email address and no phone number", () => {
    assert.deepEqual(ALL.filter((s) => s.includes("@") || /\d{3}[ .)-]+\d{3}/.test(s)), []);
  });
  it("names interpreters by two-letter initials only", () => {
    assert.ok(data.INTAKE.offeredTo.length >= 3);
    for (const w of data.INTAKE.offeredTo) assert.match(w, /^[A-Z]{2}$/, w);
  });
});

describe("the ODHH rule card is true to the code", () => {
  const job = (program: string, format: string) => ({ data: { intake: { program }, details: { format } } });
  it("matches isTravelTimeEligible", () => {
    assert.equal(isTravelTimeEligible(job("WA ODHH", "In person")), true);
    assert.equal(isTravelTimeEligible(job("WA ODHH", "Hybrid")), true);
    assert.equal(isTravelTimeEligible(job("WA ODHH", "Virtual")), false);
    assert.equal(isTravelTimeEligible(job("Apple Health", "In person")), false);
  });
  it("says in person or hybrid, ODHH only", () => {
    assert.match(data.ROSTER_RULE.yes, /ODHH/);
    assert.match(data.ROSTER_RULE.yes, /in person or hybrid/i);
    assert.match(data.ROSTER_RULE.no, /virtual/i);
  });
});
