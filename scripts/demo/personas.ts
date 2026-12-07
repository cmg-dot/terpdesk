import type { DemoClient, DemoInterpreter, InterpreterKey } from "./fixtures";
import type { JobSpec } from "./jobs";
import { at } from "./schedule";

/**
 * The "shots" persona: the cast of the database the landing page's screenshots are taken from (terpdesk_shots, on this machine only).
 * Everyone here is invented: no real person, organization or inbox. Every address is on one invented domain, which the capture checks
 * (src/lib/marketing/captureChecks.ts) allow and nothing else. The keys are the demo's, so the demo's jobs (jobs.ts) work unchanged.
 */

export const SHOTS_EMAIL_DOMAIN = "riverbend-terps.example";
/** The agency's name on the screens (NEXT_PUBLIC_AGENCY_NAME for the capture build), so the real workspace's name never appears. */
export const SHOTS_AGENCY_NAME = "Evergreen Interpreting";
export const SHOTS_ADMIN: { email: string; name: string } = { email: `admin@${SHOTS_EMAIL_DOMAIN}`, name: "Evergreen Admin" };
/** The interpreter whose phone the mobile shots show (the demo's "login #1": the one with an offer waiting). */
export const SHOTS_SIGN_IN_KEY: InterpreterKey = "christy";

const addr = (first: string, last: string): string => `${first}.${last}@${SHOTS_EMAIL_DOMAIN}`.toLowerCase();

export function shotsInterpreters(): DemoInterpreter[] {
  const person = (key: InterpreterKey, first: string, last: string, login: boolean, n: number, city: string, areas: string[], cert: string, bio: string): DemoInterpreter => ({
    key, name: `${first} ${last}`, email: addr(first, last), login, phone: `(206) 555-01${String(10 + n).padStart(2, "0")}`, city, serviceAreas: areas, certification: cert, bio,
    rates: { state: (55 + n).toFixed(2), nonState: (68 + n * 2).toFixed(2) },
  });
  return [
    person("christy", "Morgan", "Vale", true, 1, "Seattle", ["Seattle", "Bellevue"], "NIC Advanced", "Medical and mental-health settings; 9 years in the field."),
    person("ralph", "Jordan", "Ellis", true, 2, "Tacoma", ["Tacoma", "Olympia"], "NIC; BEI Basic", "Educational interpreting and pediatric appointments."),
    person("marcus", "Theo", "Brandt", false, 3, "Everett", ["Everett", "Lynnwood"], "NIC", "Higher education, conferences and workplace meetings."),
    person("sofia", "Priya", "Nair", false, 4, "Seattle", ["Seattle", "Renton"], "NIC Master", "Community and legal settings."),
    person("hannah", "Wren", "Lindgren", false, 5, "Bellevue", ["Bellevue", "Redmond"], "NIC Advanced", "Healthcare, technical and workplace assignments."),
    person("daniel", "Avery", "Lindqvist", false, 6, "Olympia", ["Olympia", "Lacey"], "CDI", "Certified Deaf Interpreter; team and mental-health work."),
    person("grace", "Noor", "Haddad", false, 7, "Seattle", ["Virtual Only"], "NIC", "Remote VRI and virtual meetings."),
    person("liam", "Callum", "Frost", false, 8, "Kent", ["Kent", "Auburn"], "NIC Advanced; SC:L", "Legal and court-adjacent assignments."),
  ];
}

export function shotsClients(): DemoClient[] {
  const c = (key: DemoClient["key"], name: string, type: DemoClient["type"], address: string, building: string, contact: string, phone: string, requester: string, requesterPhone: string): DemoClient => ({
    key, name, type, venue: name, address, building, parking: "Visitor lot behind the building", entrance: "Front desk",
    onsiteContact: contact, onsitePhone: phone,
    requester: { name: requester, email: addr(requester.split(",")[0].split(" ")[0], requester.split(",")[0].split(" ")[1]), phone: requesterPhone },
  });
  return [
    c("harborview", "Lakeshore Family Clinic", "private_hospital", "310 Lakeshore Dr, Seattle, WA 98103", "North Wing, 2nd floor", "Nora Fisk, RN", "(206) 555-0142", "Nora Fisk", "(206) 555-0142"),
    c("pscc", "Northgate Community College", "organization", "4500 College Way N, Seattle, WA 98103", "Hall B, Room 112", "Professor Mia Ostrander", "(206) 555-0157", "Kai Brennan, Disability Services", "(206) 555-0150"),
    c("cascadia", "Pinecrest Behavioral Health", "organization", "880 Cedar Ridge Blvd, Bellevue, WA 98004", "Suite 300", "Owen Marsh, LMHC", "(425) 555-0163", "Owen Marsh", "(425) 555-0163"),
    c("olympic", "Bayview Pediatrics", "organization", "2150 Fir Street, Tacoma, WA 98402", "Clinic B", "Tess Calloway, Practice Manager", "(253) 555-0171", "Tess Calloway", "(253) 555-0171"),
    c("soundTransit", "Metro Access Office", "organization", "401 Union Station Plaza, Seattle, WA 98104", "Conference Room 5B", "Rhys Dalton, ADA Coordinator", "(206) 555-0188", "Rhys Dalton", "(206) 555-0188"),
  ];
}

/**
 * The moment the shots seed is anchored to: 11:00 Pacific today, whatever time the capture is run. The demo's jobs are timed from "now", so a
 * capture at 6 AM would show a 2:30 AM appointment in the calendar.
 */
export const shotsNow = (real: Date): Date => at(real, 0, "11:00");

/** The demo's job specs with the few words that name the demo (a state request number, a meeting link) made neutral. */
export function adaptJobsForShots(specs: JobSpec[]): JobSpec[] {
  return specs.map((s) => ({
    ...s,
    srn: s.srn ? s.srn.replace(/^DEMO-/, "SRN-") : s.srn,
    // The app scrubs every part of the client's name from the notes an interpreter sees on a pending offer, so a participant called "The Okoro family"
    // would turn every "the" into "[removed]". Names without a leading article scrub cleanly.
    participant: s.participant.replace(/^The /, ""),
    meeting: s.meeting ? { ...s.meeting, link: s.meeting.link.replace("evergreen-demo-advisory", "advisory-committee") } : s.meeting,
  }));
}
