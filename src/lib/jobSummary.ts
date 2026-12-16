import { positionRole } from "@/lib/positions";
import { formatInTimeZone } from "date-fns-tz";
import { formatHoursMinutes } from "@/lib/durationFormat";
import { billingOrganizationOf, sanitizeOrganization } from "@/lib/emailOrganization";
import { genericSetting } from "@/lib/genericSetting";
import { resolveJobFormat } from "@/lib/jobFormat";
import { hasPhysicalPlace } from "@/lib/jobPlace";
import { isTravelTimeEligible } from "@/lib/travelEligibility";
import { readInterpreterNotes } from "@/lib/interpreterNotes";
import type { InterpreterNotes } from "@/lib/interpreterNotes";
import { formatReference, interpreterReference, srnOf } from "@/utils/statusEngine";
import { getIanaZone, resolveRequestTimes } from "@/utils/timezone";

/**
 * Progressive disclosure for job emails.
 *
 * `summarizeJob` returns ONLY what an interpreter may see before accepting (and what goes in any email): title, date/time,
 * format, generic setting, role and broad program type (e.g. "WA ODHH"). No address, client, notes or materials. Its APT
 * `reference` is for staff emails only: interpreter emails name the job by its date instead.
 * `jobDetailsFor` returns the full picture; it is only rendered on the secure details page after acceptance, never
 * put in an email (security.md: no PHI in outbound email).
 */

type LooseData = Record<string, unknown>;

export interface JobRequestRow {
  id: string;
  title: string | null;
  createdAt: Date | string | null;
  data: unknown;
}

export interface JobSummary {
  /** The agency's APT reference: staff emails and screens only, never shown to an interpreter. */
  reference: string;
  title: string;
  /**
   * The title as an email may show it. A state job's generated title ("ODHH SRN #202787458 — Capitol Clinic") carries the SRN and
   * the place, which never go in an email, so it reads "WA ODHH assignment" there; any other title is unchanged.
   */
  emailTitle: string;
  dateLabel: string;
  /** "Tue, Nov 18": how an interpreter email names the job in its subject ("Job offer · Tue, Nov 18"). */
  shortDate: string;
  timeLabel: string;
  /** "1 hr 30 min", or "Time to be confirmed" when the times are unknown. */
  durationLabel: string;
  format: string;
  isVirtual: boolean;
  setting: string;
  role: string;
  /** Broad program type only: "WA ODHH", "WA Apple Health" or "Agency (general)". Never the client. */
  program: string;
  /**
   * A state job's billing organization ("DVR", "WASILC", "SCC", "WSH"), sanitized (lib/emailOrganization.ts), else null. It replaces
   * `program` in the Program row of the OFFER and BOOKING CONFIRMATION emails only (security.md); every other email keeps `program`.
   */
  billingOrganization: string | null;
  /** IANA zone the times above are shown in (not rendered in emails). */
  timeZone: string;
  /** Whether accepting asks "Do you need travel time?": ODHH in person or hybrid only (lib/travelEligibility.ts). A yes/no, so safe for an email's data. */
  travelEligible: boolean;
}

export interface JobDetails extends JobSummary {
  /** "SRN #202786433" on a state job, else null (see interpreterReference). SECURE PAGE / in-app only, never an email. */
  stateReference: string | null;
  /** The SRN as stored, for "Copy job details" (lib/jobCopyText.ts). SECURE PAGE ONLY, never an email. */
  srn: string | null;
  /** The requester's organization when it is clearly one (sanitizeOrganization), for "Copy job details". SECURE PAGE ONLY. */
  organization: string | null;
  prepNotes: string;
  /** The agency's pinned booking notes for the team (lib/interpreterNotes.ts). SECURE PAGE ONLY, never an email. */
  interpreterNotes: InterpreterNotes | null;
  /** The client's name. Only on this secure page for a booked interpreter (summarizeJob, which feeds every email, never has it). */
  clientName: string;
  /** The state form's "Public" and "Mixed Group" answers (null when it did not say). Part of the job brief, not a person's details. */
  groupFlags: { isPublic: boolean | null; isMixedGroup: boolean | null };
  /** The physical place: always for an in-person job, and for a virtual job too when it has an address, room or parking note. */
  location: { venue: string; address: string; building: string; floor: string; room: string; entrance: string; parking: string; contact: string; contactMethod: string } | null;
  virtual: { platform: string; meetingLink: string; meetingId: string; passcode: string; instructions: string } | null;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** The program as a fixed label, so a free-text program value can never leak client detail into an email. */
export const fixedProgram = (rawProgram: string): string =>
  /odhh/i.test(rawProgram) ? "WA ODHH" : /apple/i.test(rawProgram) ? "WA Apple Health" : "Agency (general)";

/** The title odhhDraft.ts generates for a state job: "ODHH SRN #<srn>", optionally followed by " — <venue>". */
const GENERATED_STATE_TITLE = /^ODHH\s+SRN\s*#/i;

export function summarizeJob(request: JobRequestRow, positionNumber?: number): JobSummary {
  const data = (request.data ?? {}) as LooseData;
  const details = (data.details ?? {}) as LooseData;
  const zone = getIanaZone(text(details.timeZone) || text(details.timezone) || text(data.timeZone) || text(data.timezone));

  let dateLabel = "Date to be confirmed";
  let shortDate = "Date to be confirmed";
  let timeLabel = "Time to be confirmed";
  let durationLabel = "Time to be confirmed";
  try {
    const { startsAt, endsAt } = resolveRequestTimes(request);
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    if (!Number.isNaN(start.getTime())) {
      dateLabel = formatInTimeZone(start, zone, "EEE, MMM d, yyyy");
      shortDate = formatInTimeZone(start, zone, "EEE, MMM d");
      if (!Number.isNaN(end.getTime()) && end.getTime() > start.getTime()) durationLabel = formatHoursMinutes((end.getTime() - start.getTime()) / 60000);
      timeLabel = Number.isNaN(end.getTime())
        ? formatInTimeZone(start, zone, "h:mm a zzz")
        : `${formatInTimeZone(start, zone, "h:mm a")} – ${formatInTimeZone(end, zone, "h:mm a zzz")}`;
    }
  } catch {
    // Keep the "to be confirmed" labels.
  }

  // The app's own rule (lib/jobFormat.ts): a meeting link means online, whatever the saved format says.
  const format = resolveJobFormat(data);
  const rawSetting = text(details.setting) || text(data.setting);
  const intake = (data.intake ?? {}) as LooseData;
  const rawProgram = text(intake.program) || text(data.program);
  const program = fixedProgram(rawProgram);
  const title = text(request.title) || text(details.title) || "Interpreting assignment";
  return {
    reference: formatReference(request.id),
    title,
    emailTitle: GENERATED_STATE_TITLE.test(title) ? "WA ODHH assignment" : title,
    dateLabel,
    shortDate,
    timeLabel,
    durationLabel,
    // One of three fixed labels: "In person", "Virtual", "Hybrid (in person and virtual)".
    format: format.emailLabel,
    isVirtual: format.isVirtual,
    // One of a fixed set of generic categories (Medical, Legal, Educational, Mental Health, Social Services, Employment, General),
    // never the form's own words (lib/genericSetting.ts). Every email and the email link's pages read this.
    setting: genericSetting(rawSetting),
    role: positionRole(request.data, positionNumber),
    program,
    billingOrganization: billingOrganizationOf(data, program),
    timeZone: zone,
    travelEligible: isTravelTimeEligible(request),
  };
}

/** Everything the booked interpreter needs. SECURE PAGE ONLY: never send any of this by email. */
export function jobDetailsFor(request: JobRequestRow, positionNumber?: number): JobDetails {
  const summary = summarizeJob(request, positionNumber);
  const data = (request.data ?? {}) as LooseData;
  const details = (data.details ?? {}) as LooseData;
  const onsite = (data.onsite ?? {}) as LooseData;
  const intake = (data.intake ?? {}) as LooseData;
  const meetingLink = text(details.meetingLink) || text(details.virtualLink) || text(data.meetingLink) || text(data.virtualLink);

  return {
    ...summary,
    stateReference: interpreterReference(srnOf(data)),
    srn: srnOf(data),
    organization: sanitizeOrganization((data.requester as LooseData | undefined)?.org),
    prepNotes: text(data.prepNotes),
    interpreterNotes: readInterpreterNotes(data),
    clientName: text(details.deafParticipant),
    groupFlags: {
      isPublic: typeof intake.isPublic === "boolean" ? intake.isPublic : null,
      isMixedGroup: typeof intake.isMixedGroup === "boolean" ? intake.isMixedGroup : null,
    },
    location: summary.isVirtual && !hasPhysicalPlace(onsite)
      ? null
      : {
          // On a virtual job "Virtual" is not a place name, and the saved one-line location just says "Virtual".
          venue: summary.isVirtual && /^virtual/i.test(text(onsite.venue)) ? "" : text(onsite.venue),
          address: summary.isVirtual ? text(onsite.address) : text(onsite.address) || text(data.location),
          building: text(onsite.building),
          floor: text(onsite.floor),
          room: text(onsite.room),
          entrance: text(onsite.entrance),
          parking: text(onsite.parking),
          contact: text(onsite.contact),
          contactMethod: text(onsite.contactMethod),
        },
    virtual: summary.isVirtual
      ? {
          platform: text(details.platform) || text(data.platform),
          meetingLink,
          meetingId: text(details.meetingId) || text(data.meetingId),
          passcode: text(details.passcode) || text(details.accessCode) || text(data.passcode) || text(data.accessCode),
          instructions: text(details.virtualInstructions) || text(details.instructions) || text(data.virtualInstructions),
        }
      : null,
  };
}
