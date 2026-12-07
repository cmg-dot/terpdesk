import { describe, it } from "node:test";
import { REAL_NAMES } from "@/lib/marketing/realNames";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import * as data from "@/components/marketing/showcaseData";
import * as tourData from "@/components/marketing/showcaseTourData";
import { TOUR } from "@/components/marketing/content";
import { isTravelTimeEligible } from "@/lib/travelEligibility";
import { formatInTimeZone } from "date-fns-tz";
import { jobDateLine } from "@/lib/interpreterJobDate";
import { offerDeadlineLabel } from "@/lib/offerDeadline";
import { formatAgencyTimeRange } from "@/lib/agencyTime";
import { hoursLabel, personalJobWhen } from "@/lib/personalJobs";
import { formatHoursMinutes } from "@/lib/durationFormat";
import { timeDifference } from "@/lib/hoursReviewSummary";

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
  // The app's own strings: quoted string literals, template pieces and JSX text between tags. Never comments or code, so a word in a
  // comment can not ground a label. A label the app builds around a value is grounded separately, pinned to the one file that holds it.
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
  const offer = data.PHONE_HOME.offer;
  const S = tourData.STANDALONE;
  // Whole labels: each must be one of the app's strings exactly.
  const exact = [
    ...data.REQUEST_ROWS.map((r) => r.status),
    data.REQUESTS_SCREEN.title, data.REQUESTS_SCREEN.action, ...data.REQUESTS_SCREEN.tabs.map((t) => t.label),
    data.CALENDAR_DAY.title, data.CALENDAR_DAY.mode, data.CALENDAR_DAY.otherMode, ...data.CALENDAR_DAY.views, ...data.CALENDAR_DAY.cards.map((c) => c.status),
    data.PHONE_HOME.heading, data.PHONE_HOME.nextHeading, offer.tag, offer.footnote, ...offer.actions,
    tourData.HOURS_ROW.heading, tourData.HOURS_ROW.note, tourData.HOURS_ROW.footnote, tourData.HOURS_ROW.actions.approve, tourData.HOURS_ROW.actions.correction, tourData.HOURS_ROW.record.status, tourData.HOURS_ROW.record.signed,
    tourData.WEBSITE_ROW.heading, tourData.WEBSITE_ROW.note, tourData.WEBSITE_ROW.card.team, tourData.WEBSITE_ROW.card.status, tourData.WEBSITE_ROW.card.button, tourData.OPEN_TIMES.none, "All day",
    S.workHeading, S.workNote, ...S.tabs, S.job.tag, ...S.totals.map((t) => t.label), S.ceu.heading, S.ceu.private, ...S.ceu.meters.map((m) => m.label), S.prep.heading, ...S.prep.tabs,
  ];
  // Words the app joins with a value (a name, a date, a count): each must sit in the named file's own source, and nowhere else counts.
  const pinned: [string, string][] = [
    ["Offer received", "src/components/interpreter/HomeOfferCard.tsx"],
    ["Respond by", "src/components/interpreter/HomeOfferCard.tsx"],
    ["· Interpreter", "src/app/(interpreter)/layout.tsx"],
    ["Open calendar", "src/app/(interpreter)/interpreter-home/page.tsx"],
    ["(Virtual)", "src/lib/interpreterJobData.ts"],
    ["Organization:", "src/components/calendar/CalendarDayCard.tsx"],
    ["Scheduled", "src/components/features/hours-review/RecordSummaryRow.tsx"],
    ["Actual", "src/components/features/hours-review/RecordSummaryRow.tsx"],
    ["Credentials:", "src/components/interpreters/RosterTab.tsx"],
    ["Open times ·", "src/components/share/OpenTimesView.tsx"],
    ["This link expires", "src/components/share/OpenTimesView.tsx"],
    ["mi counted ·", "src/components/myWork/MyWorkTotals.tsx"],
    ["worked", "src/components/myWork/PersonalJobRow.tsx"],
    ["counted", "src/components/myWork/PersonalJobRow.tsx"],
  ];
  it("has labels to check", () => assert.ok(exact.length >= 25 && literals.size > 2000, `${exact.length} ${literals.size}`));
  it("finds each whole label as one of the app's strings, or lists it as exempt with a reason", () => {
    assert.deepEqual(exact.filter((l) => !exempt.has(l) && !literals.has(norm(l))), []);
  });
  it("finds each joined-up label in the one file of the app that builds it", () => {
    const source = (path: string): string => norm(readFileSync(join(process.cwd(), path), "utf8"));
    assert.deepEqual(pinned.filter(([fragment, path]) => !source(path).includes(norm(fragment))), []);
  });
  it("draws the joined-up labels it pins", () => {
    assert.ok(offer.placePrimary.endsWith("(Virtual)"));
    assert.ok(data.PHONE_HOME.openCalendar.startsWith("Open calendar"));
    assert.ok(tourData.OPEN_TIMES.zoneLine.startsWith("Open times ·") && tourData.OPEN_TIMES.expires.startsWith("This link expires"));
    assert.ok(S.totals.every((t) => t.detail.includes("mi counted ·")));
    assert.ok(S.job.pills.some((p) => p.endsWith(" worked")) && S.job.pills.some((p) => p.endsWith(" counted")));
    assert.equal(data.PHONE_HOME.role, "Interpreter");
    assert.ok(data.CALENDAR_DAY.cards.every((c) => c.organization.length > 3));
  });
  it("can fail: a made-up label is not one of the app's strings", () => assert.ok(!literals.has(norm("No conflicts with your calendar"))));
  it("has no exemption at all", () => assert.equal(data.EXEMPT_LABELS.length, 0));
});

describe("the drawn dates, times and amounts are what the app's own formatters produce", () => {
  const LA = "America/Los_Angeles";
  it("the offer's date line is jobDateLine's, and the deadline is offerDeadlineLabel's", () => {
    assert.equal(jobDateLine({ startsAt: "2026-03-05T18:30:00Z", endsAt: "2026-03-05T19:30:00Z", timeZone: LA }), data.PHONE_HOME.offer.dateLine);
    assert.equal(offerDeadlineLabel("2026-03-05T01:00:00Z", LA), data.PHONE_HOME.offer.respondBy);
  });
  it("each Day card's time is formatAgencyTimeRange's", () => {
    const spans = [["2026-03-04T17:00:00Z", "2026-03-04T18:00:00Z"], ["2026-03-04T21:00:00Z", "2026-03-04T23:00:00Z"], ["2026-03-04T23:30:00Z", "2026-03-05T00:30:00Z"]];
    assert.deepEqual(data.CALENDAR_DAY.cards.map((c) => c.time), spans.map(([a, b]) => formatAgencyTimeRange(a, b)));
  });
  it("the personal job's when, worked and counted pills are personalJobWhen's and hoursLabel's", () => {
    const j = tourData.STANDALONE.job;
    assert.equal(personalJobWhen({ startsAt: "2026-03-06T21:00:00Z", endsAt: "2026-03-06T23:00:00Z", timeZone: LA }), j.when);
    assert.deepEqual(j.pills, [`${hoursLabel(120)} worked`, "18.0 mi counted"]);
    assert.deepEqual(tourData.STANDALONE.totals.map((t) => t.hours), [hoursLabel(120), hoursLabel(390), hoursLabel(720)]);
  });
  it("the hours row's times and difference are the app's own", () => {
    const r = tourData.HOURS_ROW.record;
    assert.equal(r.scheduled, formatHoursMinutes(60));
    assert.equal(r.actual, formatHoursMinutes(55));
    assert.equal(r.difference, timeDifference(60, 55));
  });
  it("the website card's when has the weekday, then the time range as the board shows it", () => {
    const s = new Date("2026-03-02T22:00:00Z");
    const e = new Date("2026-03-02T23:30:00Z");
    assert.equal(tourData.WEBSITE_ROW.card.when, `${formatInTimeZone(s, LA, "EEE")} · ${formatInTimeZone(s, LA, "h:mm a")} to ${formatInTimeZone(e, LA, "h:mm a zzz")}`);
  });
  it("every date drawn before the 8 March clock change says PST, and the open-times header takes its first day's abbreviation", () => {
    assert.equal(formatInTimeZone(new Date("2026-03-02T20:00:00Z"), LA, "zzz"), "PST");
    assert.ok(tourData.OPEN_TIMES.zoneLine.endsWith("(PST)"));
    assert.deepEqual(tourData.OPEN_TIMES.days.map((d) => d.label), ["Mon, Mar 2", "Tue, Mar 3", "Wed, Mar 4"]);
    for (const day of [2, 3, 4, 5, 6, 7]) assert.equal(formatInTimeZone(new Date(Date.UTC(2026, 2, day, 20)), LA, "zzz"), "PST", String(day));
  });
});

describe("the drawings agree with each other", () => {
  const offerDay = (): string => data.PHONE_HOME.offer.dateLine.slice(0, 3).toLowerCase();
  const sameDay = (s: string): boolean => s.toLowerCase().startsWith(offerDay());
  it("shows the offered job on the Requests board with the title the offer carries, as an offer still awaiting a response", () => {
    const row = data.REQUEST_ROWS.find((r) => sameDay(r.meta) && r.meta.includes("10:30"));
    assert.ok(row, "the board lists the offered job");
    assert.equal(row.status, "Offer awaiting response");
    assert.equal(row.title, data.PHONE_HOME.offer.title);
  });
  it("does not book the offered job on the calendar", () => {
    const row = data.REQUEST_ROWS.find((r) => sameDay(r.meta) && r.meta.includes("10:30"));
    assert.deepEqual(data.CALENDAR_DAY.cards.filter((c) => c.title === row?.title), []);
  });
  it("draws the calendar day on a day that is not the offered day", () => {
    const names: Record<string, string> = { MON: "monday", TUE: "tuesday", WED: "wednesday", THU: "thursday", FRI: "friday" };
    assert.ok(!data.CALENDAR_DAY.dateLine.toLowerCase().startsWith(names[data.PHONE_HOME.offer.dateLine.slice(0, 3)] ?? "?"));
  });
  it("uses the real date line format: day, month and date in capitals, then the time range with its zone", () => {
    assert.match(data.PHONE_HOME.offer.dateLine, /^[A-Z]{3}, [A-Z]{3} \d{1,2} · \d{1,2}:\d{2} (AM|PM) - \d{1,2}:\d{2} (AM|PM) [A-Z]{3}$/);
  });
  it("shows a Day card for a job that is on the board with the same status, the same weekday and the same start time", () => {
    const weekday = data.CALENDAR_DAY.dateLine.slice(0, 3);
    const shared = data.CALENDAR_DAY.cards.filter((c) => data.REQUEST_ROWS.some((r) => r.title === c.title));
    assert.ok(shared.length >= 1);
    for (const c of shared) {
      const row = data.REQUEST_ROWS.find((r) => r.title === c.title)!;
      assert.equal(row.status, c.status, c.title);
      assert.ok(row.meta.startsWith(`${weekday} ${c.time.split(" – ")[0]}`), `${c.title}: ${row.meta} vs ${c.time}`);
    }
  });
  it("draws no job on the Day view that is on the board at another time", () => {
    for (const c of data.CALENDAR_DAY.cards) assert.ok(!data.REQUEST_ROWS.some((r) => r.title === c.title && !r.meta.startsWith(`${data.CALENDAR_DAY.dateLine.slice(0, 3)} `)), c.title);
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
