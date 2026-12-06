import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as content from "@/components/marketing/content";

/** Everything the landing page says is in content.ts, so it can be read and signed off in one place, and the claims can be checked. */

const strings = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
};
const ALL = strings({ ...content });
const EM_DASH = String.fromCharCode(0x2014);
const SOURCES = ["security.md section 2", "security.md section 4", "security.md section 5", "Privacy Policy", "/agencies page copy"];

describe("the words we never use", () => {
  it("has some copy to check", () => assert.ok(ALL.length > 60));
  for (const [label, pattern] of [
    ["HIPAA compliant", /hipaa[- ]compliant/i],
    ["zero PHI", /zero phi/i],
    ["a dollar sign or price", /\$|\busd\b|per month|\/mo\b/i],
    ["a guarantee", /guarantee/i],
    ["an em-dash", new RegExp(EM_DASH)],
  ] as const) {
    it(`has no ${label}`, () => assert.deepEqual(ALL.filter((s) => pattern.test(s)), []));
  }
});

describe("claims", () => {
  it("are the six in the design, each with a source we can point to", () => {
    assert.equal(content.CLAIMS.length, 6);
    for (const c of content.CLAIMS) {
      assert.ok(c.text.length > 20, c.id);
      assert.ok(SOURCES.includes(c.source), `${c.id}: ${c.source}`);
    }
    assert.equal(new Set(content.CLAIMS.map((c) => c.id)).size, 6);
  });
  it("say the 30 minute sign-out and the email import in the words of their sources", () => {
    const text = content.CLAIMS.map((c) => c.text).join(" ");
    assert.match(text, /30 minutes/);
    assert.match(text, /not AI/i);
    assert.match(text, /7 days/);
  });
});

describe("the three badges", () => {
  it("are exactly the ones in the design", () => {
    assert.deepEqual(content.BADGES.map((b) => b.text), ["ODHH travel-time rules built in", "PHI scrubbed from server logs", "Auto sign-out after 30 minutes"]);
  });
});

describe("features", () => {
  it("each audience has features and 3 to 4 steps", () => {
    for (const a of ["agencies", "interpreters"] as const) {
      assert.ok(content.AUDIENCES[a].features.length >= 5, a);
      const steps = content.AUDIENCES[a].steps.length;
      assert.ok(steps >= 3 && steps <= 4, `${a}: ${steps}`);
      assert.ok(content.AUDIENCES[a].label && content.AUDIENCES[a].promise);
    }
  });
  it("mark billing preparation and personal invoices as coming soon and everything else as live", () => {
    const all = [...content.AUDIENCES.agencies.features, ...content.AUDIENCES.interpreters.features];
    const soon = all.filter((f) => f.status === "soon");
    assert.deepEqual(soon.map((f) => f.id), ["billing", "personal-invoices"]);
    for (const f of all) assert.ok(f.status === "live" || f.status === "soon", f.id);
    assert.equal(new Set(all.map((f) => f.id)).size, all.length, "feature ids are unique");
  });
});

describe("the rest", () => {
  it("has a FAQ, navigation, hero copy, demo copy and an empty transcript until Christy records", () => {
    assert.ok(content.FAQ.length >= 5 && content.FAQ.every((f) => f.q && f.a));
    assert.deepEqual(content.NAV.map((n) => n.href), ["#features", "#how-it-works", "#demo", "#security"]);
    assert.equal(content.HERO.headline.join(" "), "Your interpreting business. One place.");
    assert.ok(content.HERO.agencies && content.HERO.interpreters);
    assert.deepEqual(content.DEMO_TRANSCRIPT, []);
    assert.equal(content.DEMO_COPY.soonTitle, "Demo Walkthrough Coming Soon: Narrated by Christy");
  });
});

describe("review fixes", () => {
  it("the email claim says an offer may name the organization, and keeps the real limits", () => {
    const claim = content.CLAIMS.find((c) => c.id === "email-content");
    assert.ok(claim);
    assert.match(claim.text, /may name the organization/i);
    assert.match(claim.text, /never carry/i);
    assert.ok(!/never carry client or patient details/i.test(claim.text), "the old wording was contradicted by the offer email");
    assert.equal(claim.source, "security.md section 4");
    const faq = content.FAQ.find((f) => /protected/i.test(f.q));
    assert.ok(faq && !/carry no client or patient details/i.test(faq.a));
  });
  it("billing preparation is Coming soon, and nothing else on the page promises it as available", () => {
    const billing = content.AUDIENCES.agencies.features.find((f) => f.id === "billing");
    assert.equal(billing?.status, "soon");
    assert.ok(!/billing/i.test(content.HERO.agencies));
    assert.ok(!content.AUDIENCES.agencies.steps.some((s) => /billing/i.test(`${s.title} ${s.body}`)));
  });
});
