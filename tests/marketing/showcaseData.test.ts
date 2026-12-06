import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import * as data from "@/components/marketing/showcaseData";
import { TOUR } from "@/components/marketing/content";
import { isTravelTimeEligible } from "@/lib/travelEligibility";

/** The words in the landing page's drawings: invented data only, and every screen label is one the real app has. */

const strings = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
};
const ALL = [...strings({ ...data }), ...strings(TOUR)];
const EM_DASH = String.fromCharCode(0x2014);

describe("the words we never use", () => {
  it("has some copy to check", () => assert.ok(ALL.length > 60, String(ALL.length)));
  for (const [label, pattern] of [
    ["HIPAA compliant", /hipaa[- ]compliant/i],
    ["SOC 2", /soc ?2/i],
    ["zero PHI", /zero phi/i],
    ["a dollar sign or price", /\$|\busd\b|per month|\/mo\b/i],
    ["an em-dash", new RegExp(EM_DASH)],
    ["a guarantee", /guarantee/i],
    ["the word instant", /\binstant/i],
  ] as const) {
    it(`has no ${label}`, () => assert.deepEqual(ALL.filter((s) => pattern.test(s)), []));
  }
});

describe("invented data only", () => {
  it("has no name from the leak list", () => {
    assert.deepEqual(ALL.filter((s) => /Christy|Ralph|Harborview|Cascadia|Sound Transit|Puget Sound|Olympic|ASL Professionals|McDade|Silva/i.test(s)), []);
  });
  it("has no email address and no phone number", () => {
    assert.deepEqual(ALL.filter((s) => s.includes("@") || /\d{3}[ .)-]+\d{3}/.test(s)), []);
  });
  it("names interpreters by two-letter initials only", () => {
    const whos = [...data.REQUEST_ROWS.map((r) => r.who), ...data.INTAKE.offeredTo].filter(Boolean);
    assert.ok(whos.length >= 4);
    for (const w of whos) assert.match(w, /^[A-Z]{2}$/, w);
  });
  it("shows the invoice preview with hours and miles and no amount", () => {
    assert.equal(data.INVOICE_PREVIEW.number, "INV-0001");
    assert.equal(data.INVOICE_PREVIEW.chip, "Coming soon");
    for (const l of data.INVOICE_PREVIEW.lines) {
      assert.match(l.hours, /\bh\b|hour/i);
      assert.match(l.miles, /\bmi\b/);
    }
  });
});

describe("every label a drawing shows is one the real app has", () => {
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (full.replace(/\\/g, "/").includes("src/components/marketing")) continue;
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name)) files.push(full);
    }
  };
  walk(join(process.cwd(), "src"));
  const app = files.map((f) => readFileSync(f, "utf8")).join("\n").toLowerCase().replace(/&amp;/g, "&");
  const exempt = new Set(data.EXEMPT_LABELS.map((e) => e.text));
  const labels = [
    ...data.REQUEST_ROWS.map((r) => r.status),
    data.REQUESTS_SCREEN.title, data.REQUESTS_SCREEN.action, ...data.REQUESTS_SCREEN.tabs.map((t) => t.label),
    data.CALENDAR_SCREEN.title, data.CALENDAR_SCREEN.mode,
    data.OFFER.kicker, data.OFFER.note, data.OFFER.accept, data.OFFER.decline,
    data.MILEAGE.heading, data.MILEAGE.reported.label, data.MILEAGE.approved.label,
    data.INVOICE_PREVIEW.number,
  ];
  it("has labels to check", () => assert.ok(labels.length >= 15));
  it("finds each one in the app's source, or lists it as exempt with a reason", () => {
    const missing = labels.filter((l) => !exempt.has(l) && !app.includes(l.toLowerCase()));
    assert.deepEqual(missing, []);
  });
  it("has exactly one exemption, with its reason", () => {
    assert.equal(data.EXEMPT_LABELS.length, 1);
    assert.equal(data.EXEMPT_LABELS[0].text, "No conflicts with your calendar");
    assert.ok(data.EXEMPT_LABELS[0].reason.length > 30);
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

describe("the tour copy", () => {
  it("has the three rows in order", () => assert.deepEqual(TOUR.map((t) => t.id), ["intake", "roster", "mobile"]));
  it("says staff review the draft before it is offered, and that import is not AI", () => {
    const intake = strings(TOUR[0]).join(" ");
    assert.match(intake, /review/i);
    assert.match(intake, /offered/i);
    assert.match(intake, /not AI/i);
  });
  it("calls personal invoices coming soon", () => assert.match(strings(TOUR[2]).join(" "), /coming soon/i));
});
