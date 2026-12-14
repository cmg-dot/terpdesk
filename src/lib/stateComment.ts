import { splitInterpreterRequest } from "@/lib/interpreterRequestText";
import { withoutMeetingDetails } from "@/lib/meetingCodes";

/**
 * Section 5's Comment as interpreters see it in the Appointment notes (owner, 2026-12-14: "Anything that is on this form can be shared with
 * terps"; the Comment only, the rest of section 5 stays agency-private). Taken out first: the meeting link, ID and passcode (they live in the
 * meeting fields, and an open offer must not reveal the meeting) and any sentence asking not to book someone (that interpreter could be
 * offered the job). Null when nothing is left, or when it only repeats the Appointment Note. Pure.
 */

export const STATE_COMMENT_LABEL = "Comment (state form):";

const squash = (value: string): string => value.replace(/\s+/g, " ").trim().toLowerCase();
const isNumbersOnly = (value: string): boolean => /^\d[\d \t-]{3,}\d$/.test(value.trim());

export function interpreterComment(comment: string | null, appointmentNote: string | null): string | null {
  // Only a number ("2272820"): the state's own reference, which may identify the client, so it stays private (like such a note).
  if (!comment || isNumbersOnly(comment)) return null;
  const kept = comment
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => splitInterpreterRequest(sentence).doNotBook.length === 0)
    .join(" ");
  const clean = withoutMeetingDetails(kept);
  if (!clean) return null;
  if (appointmentNote && (squash(appointmentNote) === squash(clean) || squash(appointmentNote) === squash(comment))) return null;
  return `${STATE_COMMENT_LABEL} ${clean}`;
}
