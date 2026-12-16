import { settingLabel } from "@/lib/settingLabel";
import { billingOrganizationOf } from "@/lib/emailOrganization";
import { fixedProgram } from "@/lib/jobSummary";
import { resolveJobFormat } from "@/lib/jobFormat";
import { readInterpreterNotes } from "@/lib/interpreterNotes";
import type { InterpreterNotes } from "@/lib/interpreterNotes";
import { isMentalHealthJob } from "@/lib/mentalHealth";
import { realOrganization } from "@/lib/jobHeadline";
import { scrubOfferNotes } from "@/lib/offerNotes";
import { withoutStateComment } from "@/lib/stateComment";

/**
 * What an interpreter's browser may receive about a job. The raw `requests.data` holds staff-only material (the client's
 * name (shared only with a booked interpreter, below), agency-private notes with the state's section 5, the original forwarded email, the requester and billing
 * contacts, ProviderOne and ODHH access codes, the requested interpreter, the state's flags, other interpreters' questions
 * and hours), so nothing is copied from it wholesale.
 *
 * ALLOWLIST: the result is built field by field from the names below. A key added to `requests.data` later is never sent
 * until someone adds it here on purpose, which is the safe way round for a HIPAA-minded app.
 *
 * Two levels of access:
 *  - "offer"  (a pending offer, or anything that is not a live booking): the schedule, format, a generic setting, the
 *    platform's name and where to go: the facility, its building / floor / room and the street address, so the interpreter can
 *    judge the trip before accepting (in the app only: emails never carry a place); the appointment notes scrubbed of the
 *    client's details (offerNotes) and a mental health yes / no. No parking, entrance, on-site contact, meeting link, meeting
 *    id, passcode, instructions, notes as written or client: those are shared after the interpreter accepts.
 *  - "booked" (an accepted booking): the above plus the full place, the virtual meeting details, the preparation notes and the
 *    client's name (details.deafParticipant). The prior-authorization number and every other staff-only key stay out.
 *  - "closed" (declined, withdrawn, expired, given back or cancelled): as an offer, but the place's name only.
 */

type Loose = Record<string, unknown>;
/** "closed": anything the interpreter no longer holds or can answer (declined, withdrawn, expired, cancelled): the place's name only. */
export type JobAccess = "closed" | "offer" | "booked";

const isObject = (value: unknown): value is Loose => typeof value === "object" && value !== null && !Array.isArray(value);
const asObject = (value: unknown): Loose => (isObject(value) ? value : {});
const text = (value: unknown): string => (typeof value === "string" || typeof value === "number" ? String(value).trim() : "");
const orNull = (value: unknown): string | null => text(value) || null;

/** `details` fields the interpreter screens read for the schedule. */
const SCHEDULE_KEYS = ["startDate", "startTime", "endDate", "endTime"] as const;
/** `onsite` fields an offer shows too: where the job is. */
const OFFER_PLACE_KEYS = ["address", "building", "floor", "room"] as const;
/** `onsite` fields shared only after acceptance: how to get in, and who to meet. */
const BOOKED_PLACE_KEYS = ["parking", "entrance", "contact", "contactMethod"] as const;

export interface InterpreterJobView {
  setting: string;
  format: string;
  isVirtual: boolean;
  location: string;
  platform: string | null;
  meetingLink: string | null;
  meetingId: string | null;
  passcode: string | null;
  virtualInstructions: string | null;
  /** The agency's preparation notes for interpreters (never the agency-private notes). Shared once booked. */
  prepNotes: string;
  /**
   * The same notes on a live offer, scrubbed of the client's details first (lib/offerNotes.ts), so the interpreter can decide before
   * accepting. "" when booked (they get `prepNotes` as written) or closed.
   */
  offerNotes: string;
  /** True when the agency wrote appointment notes but the scrub removed all of them from a live offer (the screen says so). */
  offerNotesRemoved: boolean;
  /** A mental health appointment (lib/mentalHealth.ts): only the yes / no, never the billing modifier. False once closed. */
  mentalHealth: boolean;
  /** The agency's pinned booking notes for the team (lib/interpreterNotes.ts). Shared once booked; null otherwise. */
  interpreterNotes: InterpreterNotes | null;
  /** The state form's "Public" and "Mixed Group" answers (null when it did not say): the job brief, not a person's details. */
  groupFlags: { isPublic: boolean | null; isMixedGroup: boolean | null };
  /**
   * The organization the job is for ("Seattle Children's Hospital", "University of Washington - DECOD"): requester.org only, never the
   * requester's or billing contact's name, email or phone. Null when none is on file (a program placeholder such as "WA ODHH" is none).
   */
  organization: string | null;
  /**
   * A state job's billing organization, cleaned of any contact's name ("WASILC", "DVR"): the same value the offer and booking emails
   * show as Program (lib/emailOrganization.ts billingOrganizationOf). Null on any other job.
   */
  billingOrganization: string | null;
  /** The client's name (details.deafParticipant). Shared ONLY with an interpreter who is booked on the job: null on an offer. */
  clientName: string | null;
  /** An offer for a job that has meeting credentials, which stay on the server until the offer is accepted. */
  credentialsLocked: boolean;
  details: Loose;
  onsite: Record<string, string>;
  /** Only the program and the SRN (the interpreter's own link to the state's portal). */
  data: { intake: { program?: string; odhhSrn?: string } };
}

export function interpreterJobView(requestData: unknown, access: JobAccess): InterpreterJobView {
  const data = asObject(requestData);
  const details = asObject(data.details);
  const onsite = asObject(data.onsite);
  const intake = asObject(data.intake);
  const booked = access === "booked";

  const link = text(details.meetingLink) || text(details.virtualLink) || text(data.meetingLink) || text(data.virtualLink);
  const venue = text(onsite.venue);
  // A job that carries a meeting link is online whatever its format says (a form read as "In person" before its link was found
  // must not hide the link): it is shown as Hybrid when it also has a physical place, else as Virtual. The same rule as the emails.
  const { isVirtual, display: format } = resolveJobFormat(data);
  const setting = settingLabel(data.setting, details.setting);
  const timeZone = text(details.timeZone) || "America/Los_Angeles";

  const meetingId = text(details.meetingId) || text(data.meetingId);
  const passcode = text(details.passcode) || text(details.accessCode) || text(data.passcode) || text(data.accessCode);
  const instructions = text(details.virtualInstructions) || text(details.instructions) || text(data.virtualInstructions);
  const lower = link.toLowerCase();
  const platform =
    text(details.platform) || text(data.platform) || (lower.includes("zoom") ? "Zoom" : lower.includes("teams") ? "Microsoft Teams" : lower.includes("meet.google") ? "Google Meet" : "Virtual");

  const onsiteView: Record<string, string> = { venue: venue || (isVirtual ? "Virtual" : "Location pending") };
  // A live offer for an in-person job shows where it is; a virtual offer's place (if it has one) waits for acceptance like the link,
  // and a closed one shows only the place's name.
  const showsPlace = booked || (access === "offer" && !isVirtual);
  for (const key of OFFER_PLACE_KEYS) onsiteView[key] = showsPlace ? text(onsite[key]) : "";
  for (const key of BOOKED_PLACE_KEYS) onsiteView[key] = booked ? text(onsite[key]) : "";

  const virtualLabel = platform ? `${platform} (Virtual)` : "Virtual";
  // "Legacy Salmon Creek · Ocean 8 · 2211 NE 139th St": the facility, its room, then the street address (in-person jobs only).
  const fullPlace = isVirtual ? "" : [venue, text(onsite.room), text(onsite.address)].filter(Boolean).join(" · ");
  const location = isVirtual
    ? text(data.location) && booked ? text(data.location) : virtualLabel
    : booked
      ? text(data.location) || fullPlace || "Location pending"
      : showsPlace
        ? fullPlace || "Location pending"
        : venue || "Location pending";

  const schedule: Loose = {};
  for (const key of SCHEDULE_KEYS) if (text(details[key])) schedule[key] = text(details[key]);

  const virtualFields: Loose = booked
    ? { meetingLink: orNull(link), virtualLink: orNull(link), meetingId: orNull(meetingId), passcode: orNull(passcode), accessCode: orNull(passcode), virtualInstructions: orNull(instructions) }
    : {};

  const offerNotes =
    access === "offer"
      ? // The state form's Comment is about the client and may hold the meeting in any wording: booked interpreters only (stateComment.ts).
        scrubOfferNotes(withoutStateComment(text(data.prepNotes)), {
          clientName: text(details.deafParticipant),
          clientDob: text(intake.clientDob),
          providerOne: text(intake.providerOneNumber),
          priorAuth: text(intake.priorAuthNumber),
        })
      : { text: "", removed: false };

  return {
    setting,
    format,
    isVirtual,
    location,
    platform: isVirtual ? platform : orNull(details.platform),
    meetingLink: booked ? orNull(link) : null,
    meetingId: booked ? orNull(meetingId) : null,
    passcode: booked ? orNull(passcode) : null,
    virtualInstructions: booked ? orNull(instructions) : null,
    prepNotes: booked ? text(data.prepNotes) : "",
    offerNotes: offerNotes.text,
    offerNotesRemoved: offerNotes.removed,
    mentalHealth: access !== "closed" && isMentalHealthJob(data),
    interpreterNotes: booked ? readInterpreterNotes(data) : null,
    clientName: booked ? orNull(details.deafParticipant) : null,
    groupFlags: {
      isPublic: typeof intake.isPublic === "boolean" ? intake.isPublic : null,
      isMixedGroup: typeof intake.isMixedGroup === "boolean" ? intake.isMixedGroup : null,
    },
    organization: realOrganization(text(asObject(data.requester).org)),
    billingOrganization: billingOrganizationOf(data, fixedProgram(text(intake.program) || text(data.program))),
    credentialsLocked: !booked && isVirtual && Boolean(link || meetingId || passcode),
    details: { ...schedule, setting, format, timeZone, platform: isVirtual ? platform : orNull(details.platform), ...virtualFields },
    onsite: onsiteView,
    data: {
      intake: {
        ...(text(intake.program) ? { program: text(intake.program) } : {}),
        ...(text(intake.odhhSrn) ? { odhhSrn: text(intake.odhhSrn) } : {}),
      },
    },
  };
}
