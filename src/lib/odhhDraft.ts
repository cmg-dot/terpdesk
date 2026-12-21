import type { RequestData } from "@/db/schema";
import { FORMAT_LABELS, ODHH_PROGRAM, ODHH_TIME_ZONE_LABEL, type ParsedIntakeEmail } from "@/lib/odhhEmailParser";
import { contactMethodText, stateFlagsLine, type FormExtras } from "@/lib/odhhFormFields";
import { meetingCodesFrom } from "@/lib/meetingCodes";
import { liftVirtualMeeting, textBesideLink } from "@/lib/odhhMeetingLift";
import { interpreterComment } from "@/lib/stateComment";
import { PREP_ID_LABEL, scrubPrepIds } from "@/lib/odhhPrepScrub";
import { roomFromPlace } from "@/lib/odhhRoom";
import { parentOrganization } from "@/lib/stateOrganization";
import { teamRequest } from "@/lib/odhhTeam";
import { withPositionCount } from "@/lib/positions";
import { providerOneFromStateText } from "@/lib/providerOne";

/**
 * What a state request email says, as the app's request data. Used twice: to make the draft request when the email is
 * new, and as the "form's view" that fills the blanks of an existing job when an email arrives for its SRN again
 * (see odhhEnrich.ts). Pure: no I/O.
 */

/** Only the appointment note goes into the interpreter-visible preparation notes (the parser already caps it). */
const MAX_PREP_NOTES_LENGTH = 1000;

/** The private-notes line a numbers-only appointment note is kept under (the same words odhhEnrich.ts uses for the note). */
export const NUMERIC_NOTE_LABEL = "Appointment note (state form):";

/** "2272820": an Appointment Note of five or more digits and nothing else (spaces and dashes allowed between them). */
export const isNumbersOnlyNote = (note: string | null | undefined): boolean => /^\d[\d \t-]{3,}\d$/.test((note ?? "").trim()) && ((note ?? "").match(/\d/g)?.length ?? 0) >= 5;

export interface DraftInput {
  parsed: ParsedIntakeEmail;
  extras: FormExtras;
  srn: string | null;
  /** The forwarding address: the requester's contact only when the email names no requestor at all. */
  fromEmail: string;
  subject: string;
  rawContent: string;
  contentHash: string;
  receivedAt: string;
  warnings: string[];
  startsAt: Date;
  endsAt: Date;
}

export const draftTitle = ({ srn, parsed, subject, fromEmail }: Pick<DraftInput, "srn" | "parsed" | "subject" | "fromEmail">): string =>
  srn ? `ODHH SRN #${srn}${parsed.venue ? ` — ${parsed.venue}` : ""}` : subject.trim().slice(0, 200) || `Inbound email from ${fromEmail}`;

export function buildDraftData(input: DraftInput): RequestData {
  const { parsed, extras, srn, fromEmail, subject, rawContent, contentHash, receivedAt, warnings, startsAt, endsAt } = input;
  const hasRequestor = Boolean(parsed.requestorName || parsed.requestorPhone || parsed.requestorEmail);
  // Section 5 stays whole in the private block. Its "Comment:" is also shared with interpreters (owner, 2026-12-14), after the
  // Appointment Note and labelled, without its meeting details or a do-not-book sentence, and not when it repeats the note (stateComment.ts).
  // An Appointment Note that is only a number ("2272820") is the state's own reference, not guidance for the interpreter, and may
  // identify the client: it goes to the agency-private notes, never the interpreter-visible preparation notes.
  const numericNote = isNumbersOnlyNote(parsed.appointmentNote) ? (parsed.appointmentNote ?? "").trim() : null;
  const commentLine = interpreterComment(parsed.stateComment, parsed.appointmentNote);
  // A bare 8-digit number inside the note (a case or client number) is moved to the private notes too (see odhhPrepScrub.ts).
  const scrubbed = scrubPrepIds([numericNote ? "" : (parsed.appointmentNote ?? ""), commentLine ?? ""].filter(Boolean).join("\n\n").slice(0, MAX_PREP_NOTES_LENGTH));
  const prepNotes = scrubbed.text;
  const contactMethod = contactMethodText(extras);
  // Agency-private notes: the state's flags first, then a numbers-only appointment note and any number moved out of the note, then
  // the whole of section 5 (gender, hearing identity, comments, ...).
  const privateNotes = [
    stateFlagsLine(extras),
    numericNote ? `${NUMERIC_NOTE_LABEL} ${numericNote}` : "",
    scrubbed.moved.length > 0 ? `${PREP_ID_LABEL} ${scrubbed.moved.join(", ")}` : "",
    parsed.clientInfoBlock ?? "",
  ].filter(Boolean).join("\n\n");
  // How many interpreters the requester asked for (written in the note or the client section's comment). A size the text leaves
  // unclear is flagged for staff in the parse warnings.
  const team = teamRequest(parsed.appointmentNote, parsed.clientInfoBlock);
  if (team.warning && !warnings.includes(team.warning)) warnings.push(team.warning);
  // The room: the form's own Room line, else a short code the Location line held ("E1"), else a numbered unit written into the
  // Location or Address line ("... Ocean 8"). It is never the place's name: a unit found in the venue is taken out of it.
  const placeRoom = (extras.room ?? parsed.locationCode) ? null : roomFromPlace(parsed.venue, parsed.address);
  const room = extras.room ?? parsed.locationCode ?? placeRoom?.room ?? null;
  const venue = placeRoom?.room ? placeRoom.venue : parsed.venue ?? "";
  // A virtual job whose join link is not on the meeting line: it may sit in the Directions & Parking note, the Appointment Note, or
  // on a line of its own (see odhhMeetingLift.ts). The link goes to the meeting fields, so it is a button for the interpreter. Only
  // a link lifted from the parking note is taken out of that note.
  const found = !parsed.meetingLink && parsed.format === "virtual" ? liftVirtualMeeting({ parking: extras.parking, appointmentNote: parsed.appointmentNote, rawContent, comment: parsed.stateComment }) : null;
  const lifted = found?.lifted ?? null;
  const meetingLink = parsed.meetingLink ?? lifted?.meetingLink ?? null;
  // A job with a link: a passcode or meeting ID written in the Comment or the Appointment Note ("The passcode for the Zoom link is 538628"),
  // or on the lines right after the link (a pasted Teams block), fills the empty meeting fields. Never on a job without a link (a
  // building's door code is not a meeting passcode).
  const codes = meetingLink ? [parsed.stateComment, parsed.appointmentNote, textBesideLink(rawContent, meetingLink)].map(meetingCodesFrom) : [];
  const meetingId = lifted?.meetingId ?? codes.find((c) => c.meetingId)?.meetingId ?? null;
  const passcode = lifted?.passcode ?? codes.find((c) => c.passcode)?.passcode ?? null;
  const parking = found?.from === "parking" ? found.lifted.rest : extras.parking;
  const providerOne = providerOneFromStateText(parsed.clientInfoBlock) ?? providerOneFromStateText(rawContent);

  const data: RequestData = {
    brief: {},
    intake: {
      program: ODHH_PROGRAM,
      ...(srn ? { odhhSrn: srn } : {}),
      ...(extras.requestedInterpreter ? { requestedInterpreter: extras.requestedInterpreter } : {}),
      ...(extras.preAuthorizationRequired ? { preAuthorizationRequired: true } : {}),
      ...(extras.crucialAppointment ? { crucialAppointment: true } : {}),
      ...(extras.bookingPeriod ? { bookingPeriod: extras.bookingPeriod } : {}),
      ...(extras.isPublic !== null ? { isPublic: extras.isPublic } : {}),
      ...(extras.isMixedGroup !== null ? { isMixedGroup: extras.isMixedGroup } : {}),
      // The client's WA # (staff-only, like the rest of section 5), so Staffing shows it without anyone retyping it.
      ...(providerOne ? { providerOneNumber: providerOne } : {}),
    },
    details: {
      timeZone: ODHH_TIME_ZONE_LABEL,
      ...(parsed.format ? { format: FORMAT_LABELS[parsed.format], formatCode: parsed.format } : {}),
      ...(parsed.clientName ? { deafParticipant: parsed.clientName } : {}),
      ...(parsed.purpose ? { purpose: parsed.purpose } : {}),
      ...(extras.setting ? { setting: extras.setting } : {}),
      ...(parsed.platform ? { platform: parsed.platform } : {}),
      ...(meetingLink ? { meetingLink, virtualLink: meetingLink } : {}),
      ...(meetingId ? { meetingId } : {}),
      ...(passcode ? { passcode } : {}),
    },
    // The ODHH "Appointment Note" lands in the agency's Preparation notes field, so staff review it before booking.
    // Preparation notes are shared with booked interpreters, so they hold ONLY the appointment note from the email.
    ...(prepNotes ? { prepNotes } : {}),
    // The whole CLIENT/EMPLOYEE INFORMATION section (gender, hearing identity, comments, ...) is sensitive: it goes
    // to "Agency-private notes" (requests.data.privateNotes), which interpreters never receive.
    ...(privateNotes ? { privateNotes } : {}),
    onsite: {
      venue,
      address: parsed.address ?? "",
      ...(extras.building ? { building: extras.building } : {}),
      ...(extras.floor ? { floor: extras.floor } : {}),
      // Directions and parking ("CODE 793775"): shown to booked interpreters, including on a virtual job that also has a place.
      ...(parking ? { parking } : {}),
      ...(room ? { room } : {}),
      ...(extras.contactName ? { contact: extras.contactName } : {}),
      ...(contactMethod ? { contactMethod } : {}),
    },
    overview: { location: venue || parsed.address || (parsed.format === "virtual" ? "Virtual" : "TBD"), status: "Unfilled / draft" },
    // One-time requester for this job: the ODHH requestor from the email. `oneTime` stops the edit page from swapping in
    // a saved client's default contact (it matches saved clients by organisation name). The organization is the form's
    // "Billing Organization Name" (DVR, Seattle Children's, ...), and "WA ODHH" only when the form names none.
    requester: {
      // The billing organization, else an organization named as the Requestor Location (stateOrganization.ts), else the program.
      org: parentOrganization(extras) ?? "WA ODHH",
      oneTime: true,
      ...(extras.billingOrganization ? { billOrg: extras.billingOrganization } : {}),
      ...(extras.billingContactName ? { billContact: extras.billingContactName } : {}),
      ...(extras.billingContactEmail ? { billEmail: extras.billingContactEmail } : {}),
      ...(extras.billingContactPhone ? { billPhone: extras.billingContactPhone } : {}),
      ...(hasRequestor
        ? {
            ...(parsed.requestorName ? { name: parsed.requestorName } : {}),
            ...(parsed.requestorPhone ? { phone: parsed.requestorPhone } : {}),
            ...(parsed.requestorEmail ? { email: parsed.requestorEmail } : {}),
          }
        : { email: fromEmail }),
    },
    schedule: {
      date: parsed.date,
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    },
    source: {
      channel: "aws_lambda_email",
      fromEmail,
      subject,
      rawContent,
      // Fingerprint of the email text (not the text): lets a repeat of an email with no readable SRN be recognised.
      contentHash,
      receivedAt,
      parseWarnings: warnings,
    },
  };
  // A team request opens that many positions (every place the count is stored, kept in step: see positions.ts).
  return team.count ? withPositionCount(data, team.count) : data;
}
