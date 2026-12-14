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
  it("mark only billing preparation as coming soon; personal invoices went live with Interpreter Pro (2026-12-15)", () => {
    const all = [...content.AUDIENCES.agencies.features, ...content.AUDIENCES.interpreters.features];
    const soon = all.filter((f) => f.status === "soon");
    assert.deepEqual(soon.map((f) => f.id), ["billing"]);
    for (const f of all) assert.ok(f.status === "live" || f.status === "soon", f.id);
    assert.equal(new Set(all.map((f) => f.id)).size, all.length, "feature ids are unique");
  });
});

describe("free vs Interpreter Pro (2026-12-15: card-required 14-day trial; no prices on this page)", () => {
  const answer = (q: RegExp): string => content.FAQ.find((f) => q.test(f.q))?.a ?? "";
  it("marks exactly the interpreter's own-work features as Interpreter Pro", () => {
    const all = [...content.AUDIENCES.agencies.features, ...content.AUDIENCES.interpreters.features];
    assert.deepEqual(all.filter((f) => f.pro).map((f) => f.id), ["records", "sharing", "personal-invoices"]);
  });
  it("tells interpreters agency work is free and their own workspace is Interpreter Pro, with a 14-day free trial", () => {
    const note = content.AUDIENCES.interpreters.note ?? "";
    for (const part of ["Agency work is always free", "agency jobs, hours, mileage and your profile", "Interpreter Pro", "14-day free trial"]) assert.ok(note.includes(part), part);
    assert.equal(content.AUDIENCES.agencies.note, undefined);
  });
  it("no FAQ answer implies personal records come free", () => {
    const all = content.FAQ.map((f) => f.a).join(" ");
    for (const gone of ["keep your calendar, mileage and records in one place", "Interpreters can create an account today."]) assert.equal(all.includes(gone), false, gone);
    for (const q of [/without an agency/i, /cost/i]) {
      const a = answer(q);
      for (const part of ["free", "Interpreter Pro", "14-day free trial"]) assert.ok(a.includes(part), `${q}: ${part}`);
    }
    assert.ok(answer(/without an agency/i).includes("your own jobs, invoices, expenses and tax summary, CEUs, glossary, calendar feed and open-times links"));
    assert.ok(answer(/who is terpdesk for/i).includes("with Interpreter Pro"));
  });
  it("the closing line offers a free account and the Interpreter Pro trial", async () => {
    assert.equal(content.CTA.closingNote, "Tell us how your agency works and we will set up your workspace with you. Interpreters can create a free account today and try Interpreter Pro free for 14 days.");
    const { readFileSync } = await import("node:fs");
    const source = readFileSync("src/components/marketing/ClosingCta.tsx", "utf8");
    assert.ok(source.includes("{CTA.closingNote}") && !source.includes("start on their own today"));
  });
  it("the standalone tour row and the last interpreter step say it is Interpreter Pro", () => {
    const s = content.TOUR.find((t) => t.id === "standalone");
    assert.match(s?.body ?? "", /^No agency yet\? With Interpreter Pro,/);
    assert.ok(s?.bullets.includes("Interpreter Pro starts with a 14-day free trial. Agency work is always free."));
    assert.match(content.AUDIENCES.interpreters.steps[3].body, /^With Interpreter Pro,/);
  });
});

describe("the rest", () => {
  it("has a FAQ, navigation and hero copy", () => {
    assert.ok(content.FAQ.length >= 5 && content.FAQ.every((f) => f.q && f.a));
    assert.deepEqual(content.NAV.map((n) => n.href), ["#features", "#how-it-works", "#demo", "#security"]);
    assert.equal(content.HERO.headline.join(" "), "Your interpreting business. One place.");
    assert.ok(content.HERO.agencies && content.HERO.interpreters);
  });
});

describe("the launch film's words", () => {
  const transcript = content.DEMO_TRANSCRIPT.join(" ");
  it("has a four paragraph transcript: the three acts, then the end card", () => {
    assert.equal(content.DEMO_TRANSCRIPT.length, 4);
    for (const p of content.DEMO_TRANSCRIPT) assert.ok(p.length >= 60, p);
  });
  it("quotes the film's own on-screen words, so the transcript matches what a viewer reads", () => {
    for (const line of [
      "Job submitted directly or forwarded email?",
      "Forward the request email.",
      "You choose who gets the offer.",
      "Hours reviewed before anything is billed.",
      "Your work, across your agencies.",
      "Scheduling and dispatch for sign language interpreting agencies and interpreters.",
      "myterpdesk.com",
    ]) assert.ok(transcript.includes(line), line);
  });
  it("has a caption and a hero link that name no length, so a re-cut film (a voiceover) does not make them wrong", () => {
    assert.equal(content.DEMO_COPY.caption, "See how requests, staffing, and interpreter offers work together.");
    assert.equal(content.CTA.watch, "Watch the tour");
    for (const line of [content.DEMO_COPY.caption, content.CTA.watch]) assert.ok(!/\d|second|minute/i.test(line), line);
  });
  it("has a sound note, and no longer says the video is coming soon", () => {
    assert.ok(content.DEMO_COPY.soundNote.length > 20);
    assert.ok(!("soonTitle" in content.DEMO_COPY) && !("soonNote" in content.DEMO_COPY));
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
