import { randomUUID } from "node:crypto";
import type { InsertRequest, RequestData } from "@/db/schema";
import { interpreterExpenses } from "@/db/expenseSchema";
import { ceuEntries, renewalCycles } from "@/db/ceuSchema";
import { interpreterGlossaryTerms } from "@/db/glossarySchema";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";
import { normalizeRequestData } from "@/lib/requestData";
import { PUBLIC_INTAKE_CHANNEL, publicRequestTitle } from "@/lib/publicIntake";
import { SHOTS_EMAIL_DOMAIN } from "./personas";
import { ZONE_LABEL, at, localDate, plusMinutes } from "./schedule";

/**
 * What the shots database holds beyond the demo's jobs, so every page a screenshot visits has real content: website requests waiting for
 * review (the Website requests page), and for the signed-in interpreter personal jobs, an expense, a renewal cycle with CEU entries and a
 * glossary (My work, Mileage and Prep). Pure apart from generating ids.
 */

export interface ShotsExtras {
  websiteRequests: InsertRequest[];
  personalJobs: (typeof interpreterPersonalJobs.$inferInsert)[];
  expenses: (typeof interpreterExpenses.$inferInsert)[];
  cycles: (typeof renewalCycles.$inferInsert)[];
  ceuEntries: (typeof ceuEntries.$inferInsert)[];
  glossary: (typeof interpreterGlossaryTerms.$inferInsert)[];
}

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

interface WebsiteSpec { org: string; person: string; setting: string; purpose: string; format: "In person" | "Virtual"; days: number; from: string; to: string; team: string; venue?: string; address?: string }

const SPECS = (clientNames: string[]): WebsiteSpec[] => [
  { org: clientNames[0] ?? "Lakeshore Family Clinic", person: "Nora Fisk", setting: "Medical", purpose: "Follow-up visit with a Deaf patient", format: "In person", days: 4, from: "09:00", to: "10:00", team: "One interpreter", venue: clientNames[0], address: "310 Lakeshore Dr, Seattle, WA 98103" },
  { org: clientNames[1] ?? "Northgate Community College", person: "Kai Brennan", setting: "Education", purpose: "Advising meeting for a Deaf student", format: "Virtual", days: 6, from: "13:30", to: "15:00", team: "One interpreter" },
  { org: clientNames[2] ?? "Pinecrest Behavioral Health", person: "Owen Marsh", setting: "Medical", purpose: "Group session, Deaf and hearing participants", format: "In person", days: 9, from: "10:00", to: "12:00", team: "Team of two", venue: clientNames[2], address: "880 Cedar Ridge Blvd, Bellevue, WA 98004" },
];

/** `now` anchors the appointments (see shotsNow); `realNow` (default `now`) is the real clock, which the website requests were received before. */
export function buildShotsExtras(p: { now: Date; realNow?: Date; interpreterId: string; clientNames: string[] }): ShotsExtras {
  const { now, interpreterId } = p;

  const websiteRequests = SPECS(p.clientNames).map((s, i): InsertRequest => {
    const start = at(now, s.days, s.from);
    const end = at(now, s.days, s.to);
    const received = plusMinutes(p.realNow ?? now, -(3 + i * 7) * 60);
    const virtual = s.format === "Virtual";
    const raw: RequestData = {
      brief: { hearingIdentity: "deaf" },
      intake: { program: "General" },
      onsiteSignatureRequired: !virtual,
      overview: { location: virtual ? "Video call (Virtual)" : (s.venue ?? ""), status: "Unfilled / draft", startsAt: start.toISOString(), endsAt: end.toISOString() },
      details: { setting: s.setting, purpose: s.purpose, format: s.format, timeZone: ZONE_LABEL, timezone: ZONE_LABEL, startDate: localDate(start, 0), startTime: s.from, endDate: localDate(start, 0), endTime: s.to, peopleNeeding: "1", commPreferences: "ASL", qualifications: "" },
      onsite: virtual ? {} : { venue: s.venue, address: s.address },
      requester: { name: s.person, org: s.org, email: `${s.person.toLowerCase().replace(/\s+/g, ".")}@${SHOTS_EMAIL_DOMAIN}`, phone: "(206) 555-0199", prefContact: "Email", teamSuggested: s.team, oneTime: true },
      repeats: false,
      recurrenceNote: "",
      positions: "One interpreter",
      source: { channel: PUBLIC_INTAKE_CHANNEL, receivedAt: received.toISOString() },
    } as unknown as RequestData;
    return { id: randomUUID(), title: publicRequestTitle(s.setting), status: "draft", createdAt: start, updatedAt: received, data: normalizeRequestData(raw, start.toISOString(), end.toISOString()) };
  });

  const job = (daysAgo: number, from: string, to: string, label: string, setting: string, miles: string | null, roundTrip: boolean) => {
    const day = new Date(now.getTime() - daysAgo * DAY);
    return { id: randomUUID(), interpreterId, label, setting, startsAt: at(day, 0, from), endsAt: at(day, 0, to), timeZone: "America/Los_Angeles", breakMinutes: 0, miles, roundTrip, countedMiles: miles === null ? null : roundTrip ? (Number(miles) * 2).toFixed(1) : miles };
  };
  const personalJobs = [
    job(3, "09:00", "11:00", "Community workshop", "Community", "9.0", true),
    job(11, "13:00", "15:30", "Vendor meeting", "Workplace", "6.5", false),
    job(20, "10:00", "11:00", "Telehealth appointment", "Medical", null, false),
  ];

  const cycleId = randomUUID();
  const cycles = [{ id: cycleId, interpreterId, label: "Certification renewal", cycleStart: localDate(now, -400), cycleEnd: localDate(now, 330), unit: "ceu" as const, requiredTotal: "20", requiredEthics: "3", requiredPpo: "3" }];
  const ceus = [
    { id: randomUUID(), interpreterId, cycleId, earnedOn: localDate(now, -60), title: "Ethics in medical settings", provider: "Regional interpreter conference", category: "Professional Studies", amount: "0.60", unit: "ceu" as const, isEthics: true, isPpo: false },
    { id: randomUUID(), interpreterId, cycleId, earnedOn: localDate(now, -25), title: "Working in teams", provider: "Online workshop", category: "Professional Studies", amount: "0.30", unit: "ceu" as const, isEthics: false, isPpo: false },
  ];
  const expenses = [{ id: randomUUID(), interpreterId, spentOn: localDate(now, -5), category: "parking_tolls" as const, amountCents: 1450, description: "Garage parking", personalJobId: personalJobs[0].id, requestId: null }];
  const glossary = [
    { id: randomUUID(), interpreterId, term: "Audiology", rendering: "Sign for ear plus test", sourceLang: "English", targetLang: "ASL", setting: "Medical", note: "Used at the clinic intake" },
    { id: randomUUID(), interpreterId, term: "Syllabus", rendering: "Sign for paper plus list", sourceLang: "English", targetLang: "ASL", setting: "Education", note: null },
  ];
  return { websiteRequests, personalJobs, expenses, cycles, ceuEntries: ceus, glossary };
}
