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
  // The app's own strings: quoted string literals and JSX text, never comments or code, so a word in a comment can not ground a label.
  const norm = (s: string): string => s.toLowerCase().replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const literals = new Set<string>();
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const all = (re: RegExp): RegExpMatchArray[] => Array.from(src.matchAll(re));
    for (const m of all(/"([^"\n\\]{2,120})"|'([^'\n\\]{2,120})'/g)) literals.add(norm(m[1] ?? m[2]));
    // A template literal counts piece by piece: the words between its ${...} holes.
    for (const m of all(/`([^`\n\\]{2,160})`/g)) for (const piece of m[1].split(/\$\{[^}]*\}/)) if (piece.trim().length >= 2) literals.add(norm(piece));
    for (const m of all(/>\s*([^<>{}]*[A-Za-z][^<>{}]*?)\s*</g)) literals.add(norm(m[1]));
  }
  const exempt = new Set(data.EXEMPT_LABELS.map((e) => e.text));
  // Whole labels: each must be one of the app's strings exactly.
  const exact = [
    ...data.REQUEST_ROWS.map((r) => r.status),
    data.REQUESTS_SCREEN.title, data.REQUESTS_SCREEN.action, ...data.REQUESTS_SCREEN.tabs.map((t) => t.label),
    data.CALENDAR_SCREEN.title, data.CALENDAR_SCREEN.mode, data.CALENDAR_SCREEN.otherMode,
    data.OFFER.note, data.OFFER.accept, data.OFFER.decline,
    data.MILEAGE.heading, data.MILEAGE.reported.label, data.MILEAGE.approved.label,
  ];
  // Words the app joins with a value (a date, a count): the words must sit inside one of its strings.
  const fragments = ["Week of", "not approved yet", "Offer received"];
  it("has labels to check", () => assert.ok(exact.length >= 15 && literals.size > 2000, `${exact.length} ${literals.size}`));
  it("finds each whole label as one of the app's strings, or lists it as exempt with a reason", () => {
    assert.deepEqual(exact.filter((l) => !exempt.has(l) && !literals.has(norm(l))), []);
  });
  it("finds each joined-up label inside one of the app's strings", () => {
    assert.deepEqual(fragments.filter((f) => !Array.from(literals).some((l) => l.includes(norm(f)))), []);
  });
  it("draws the fragments it checks", () => {
    assert.ok(data.CALENDAR_SCREEN.rangeLabel.startsWith("Week of"));
    assert.ok(data.MILEAGE.approved.note.includes("not approved yet"));
    assert.ok(data.OFFER.kicker.startsWith("Offer received"));
  });
  it("can fail: the one exempt label really is not one of the app's strings", () => assert.ok(!literals.has(norm("No conflicts with your calendar"))));
  it("has exactly one exemption, with its reason", () => {
    assert.equal(data.EXEMPT_LABELS.length, 1);
    assert.equal(data.EXEMPT_LABELS[0].text, "No conflicts with your calendar");
    assert.ok(data.EXEMPT_LABELS[0].reason.length > 30);
  });
});

describe("the drawings agree with each other", () => {
  const dayOf = (s: string): string => s.slice(0, 3);
  it("does not show the offered time as already taken on the phone", () => {
    const offerDay = dayOf(data.OFFER.when);
    assert.deepEqual(data.PHONE_WEEK.filter((j) => j.day === offerDay), [], "a job on the day of the offer");
  });
  it("shows the offered job the same way on the Requests board and the calendar", () => {
    const row = data.REQUEST_ROWS.find((r) => r.meta.startsWith(`${dayOf(data.OFFER.when)} 10:30`));
    assert.ok(row, "the board lists the offered job");
    assert.equal(row.status, "Offer awaiting response");
    assert.ok(row.meta.includes(data.OFFER.title.split(" · ")[0]), "same setting as the offer");
    assert.deepEqual(data.CALENDAR_SCREEN.events.filter((e) => e.title === row.title), [], "a pending offer does not book the calendar");
  });
  it("shows only the jobs that really are on the board on the phone's week", () => {
    for (const j of data.PHONE_WEEK) assert.ok(data.REQUEST_ROWS.some((r) => r.title === j.title && r.meta.startsWith(j.day)), j.title);
  });
});

describe("the tour's privacy bullet", () => {
  it("uses the words of its source (jobs, expenses, CEUs and glossary), not a looser list", () => {
    const bullets = TOUR[2].bullets.join(" ");
    assert.ok(bullets.includes("jobs, expenses, CEUs and glossary"));
    assert.ok(!/notes/i.test(bullets));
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
