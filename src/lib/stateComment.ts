import { withoutMeetingDetails } from "@/lib/meetingCodes";

/**
 * Section 5's Comment as interpreters see it in the Appointment notes (owner, 2026-12-14: "Anything that is on this form can be shared with
 * terps"; the Comment only, the rest of section 5 stays agency-private). Taken out first: the meeting link, ID and passcode (they live in the
 * meeting fields) and any sentence about not booking someone (that interpreter could be offered the job). Null when nothing is left, when it
 * only repeats the Appointment Note, or when it is only a number (the state's reference). It reaches BOOKED interpreters only: an open
 * offer's notes leave the paragraph out (withoutStateComment), because the Comment is about the client and may hold the meeting in any
 * wording. Pure.
 */

export const STATE_COMMENT_LABEL = "Comment (state form):";

const squash = (value: string): string => value.replace(/\s+/g, " ").trim().toLowerCase();
const isNumbersOnly = (value: string): boolean => /^\d[\d \t-]{3,}\d$/.test(value.trim());

/** A sentence about not booking someone: a negation shortly before book / send / schedule / assign, "DNB", "anyone but", "should not be booked". */
const ABOUT_NOT_BOOKING =
  /\b(?:do\s*not|don['’]?t|dont|never|not|no|avoid)\b[^.!?]{0,40}?\b(?:book|send|schedul|assign)\w*|\bDNB\b|\banyone\s+(?:but|except)\b|\b(?:should|must)\s+not\s+be\s+(?:booked|sent|scheduled|assigned)\b/i;

export function interpreterComment(comment: string | null, appointmentNote: string | null): string | null {
  // Only a number ("2272820"): the state's own reference, which may identify the client, so it stays private (like such a note).
  if (!comment || isNumbersOnly(comment)) return null;
  const kept = comment
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !ABOUT_NOT_BOOKING.test(sentence))
    .join(" ");
  const clean = withoutMeetingDetails(kept);
  if (!clean) return null;
  if (appointmentNote && (squash(appointmentNote) === squash(clean) || squash(appointmentNote) === squash(comment))) return null;
  return `${STATE_COMMENT_LABEL} ${clean}`;
}

/** The notes without the state form's Comment paragraph: what an open offer may show. */
export const withoutStateComment = (notes: string): string =>
  notes
    .split(/\n{2,}/)
    .filter((paragraph) => !paragraph.trimStart().startsWith(STATE_COMMENT_LABEL))
    .join("\n\n")
    .trim();
