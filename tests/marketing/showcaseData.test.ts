import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import * as data from "@/components/marketing/showcaseData";
import * as tourData from "@/components/marketing/showcaseTourData";
import { TOUR } from "@/components/marketing/content";
import { isTravelTimeEligible } from "@/lib/travelEligibility";

/** The words in the landing page's drawings: invented data only, and every screen label is one the real app has. */

const strings = (value: unknown, out: string[] = []): string[] => {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
};
const ALL = [...strings({ ...data }), ...strings({ ...tourData }), ...strings(TOUR)];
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
    // JSX text sits between tags and expression braces: `>text<`, `>text{`, `}text<`, `}text{`.
    for (const m of all(/[>}]\s*([^<>{}]*[A-Za-z][^<>{}]*?)\s*[<{]/g)) literals.add(norm(m[1]));
  }
  const exempt = new Set(data.EXEMPT_LABELS.map((e) => e.text));
  const offer = data.PHONE_HOME.offer;
  // Whole labels: each must be one of the app's strings exactly.
  const exact = [
    ...data.REQUEST_ROWS.map((r) => r.status),
    data.REQUESTS_SCREEN.title, data.REQUESTS_SCREEN.action, ...data.REQUESTS_SCREEN.tabs.map((t) => t.label),
    data.CALENDAR_DAY.title, data.CALENDAR_DAY.mode, data.CALENDAR_DAY.otherMode, ...data.CALENDAR_DAY.views, ...data.CALENDAR_DAY.cards.map((c) => c.status),
    data.PHONE_HOME.heading, data.PHONE_HOME.nextHeading, offer.tag, offer.footnote, ...offer.actions,
    data.MILEAGE.heading, data.MILEAGE.reported.label, data.MILEAGE.approved.label,
    tourData.HOURS_ROW.heading, tourData.HOURS_ROW.note, tourData.HOURS_ROW.actions.approve, tourData.HOURS_ROW.actions.correction, tourData.HOURS_ROW.record.status, tourData.HOURS_ROW.record.signed,
    tourData.WEBSITE_ROW.heading, tourData.WEBSITE_ROW.note, ...tourData.WEBSITE_ROW.card.chips, tourData.WEBSITE_ROW.card.status, tourData.WEBSITE_ROW.card.button, tourData.OPEN_TIMES.none, "All day",
    tourData.STANDALONE.workHeading, tourData.STANDALONE.workNote, ...tourData.STANDALONE.tabs, tourData.STANDALONE.job.tag, tourData.STANDALONE.ceu.heading, tourData.STANDALONE.ceu.private, ...tourData.STANDALONE.ceu.meters.map((m) => m.label), tourData.STANDALONE.prep.heading, ...tourData.STANDALONE.prep.tabs,
  ];
  // Words the app joins with a value (a date, a count, a name): the words must sit inside one of its strings.
  const fragments = ["not approved yet", "Offer received", "Respond by", "Organization:", "Interpreter", "Credentials:", "Open times ·", "This link expires", tourData.HOURS_ROW.footnote, "Scheduled", "Actual"];
  it("has labels to check", () => assert.ok(exact.length >= 20 && literals.size > 2000, `${exact.length} ${literals.size}`));
  it("finds each whole label as one of the app's strings, or lists it as exempt with a reason", () => {
    assert.deepEqual(exact.filter((l) => !exempt.has(l) && !literals.has(norm(l))), []);
  });
  it("finds each joined-up label inside one of the app's strings", () => {
    assert.deepEqual(fragments.filter((f) => !Array.from(literals).some((l) => l.includes(norm(f)))), []);
  });
  it("draws the fragments it checks", () => {
    assert.ok(data.MILEAGE.approved.note.includes("not approved yet"));
    assert.equal(data.PHONE_HOME.role, "Interpreter");
    assert.ok(data.CALENDAR_DAY.cards.every((c) => c.organization.length > 3));
  });
  it("can fail: a made-up label is not one of the app's strings", () => assert.ok(!literals.has(norm("No conflicts with your calendar"))));
  it("has no exemption at all", () => assert.equal(data.EXEMPT_LABELS.length, 0));});

describe("the drawings agree with each other", () => {
  const offerDay = (): string => data.PHONE_HOME.offer.dateLine.slice(0, 3).toLowerCase();
  const sameDay = (s: string): boolean => s.toLowerCase().startsWith(offerDay());
  it("shows the offered job on the Requests board as an offer still awaiting a response, in the same setting", () => {
    const row = data.REQUEST_ROWS.find((r) => sameDay(r.meta) && r.meta.includes("10:30"));
    assert.ok(row, "the board lists the offered job");
    assert.equal(row.status, "Offer awaiting response");
    assert.ok(/medical/i.test(data.PHONE_HOME.offer.title) && row.meta.includes("Medical"), "same setting as the offer");
  });
  it("does not book the offered job on the calendar", () => {
    const row = data.REQUEST_ROWS.find((r) => sameDay(r.meta) && r.meta.includes("10:30"));
    assert.deepEqual(data.CALENDAR_DAY.cards.filter((c) => c.title === row?.title), []);
  });
  it("draws the calendar day on a day that is not the offered day, with times that do not collide with the offer", () => {
    const names: Record<string, string> = { MON: "monday", TUE: "tuesday", WED: "wednesday", THU: "thursday", FRI: "friday" };
    assert.ok(!data.CALENDAR_DAY.dateLine.toLowerCase().startsWith(names[data.PHONE_HOME.offer.dateLine.slice(0, 3)] ?? "?"));
  });
  it("uses the real date line format: day, month and date in capitals, then the time range with its zone", () => {
    assert.match(data.PHONE_HOME.offer.dateLine, /^[A-Z]{3}, [A-Z]{3} \d{1,2} · \d{1,2}:\d{2} (AM|PM) - \d{1,2}:\d{2} (AM|PM) [A-Z]{3}$/);
  });
  it("shows a Day card for a job that is on the board with the same status", () => {
    const shared = data.CALENDAR_DAY.cards.filter((c) => data.REQUEST_ROWS.some((r) => r.title === c.title));
    assert.ok(shared.length >= 1);
    for (const c of shared) assert.equal(data.REQUEST_ROWS.find((r) => r.title === c.title)?.status, c.status, c.title);
  });
});

describe("the tour's privacy bullet", () => {
  it("uses the words of its source (jobs, expenses, CEUs and glossary), not a looser list", () => {
    const bullets = TOUR[4].bullets.join(" ");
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
  it("has the five rows in order", () => assert.deepEqual(TOUR.map((t) => t.id), ["intake", "roster", "hours", "website", "standalone"]));
  it("says staff review the draft before it is offered, and that import is not AI", () => {
    const intake = strings(TOUR[0]).join(" ");
    assert.match(intake, /review/i);
    assert.match(intake, /offered/i);
    assert.match(intake, /not AI/i);
  });
  it("calls personal invoices coming soon", () => assert.match(strings(TOUR[4]).join(" "), /coming soon/i));
});
