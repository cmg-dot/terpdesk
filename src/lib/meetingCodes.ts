/**
 * A meeting's passcode and ID as people write them in a note or the state form's Comment ("The passcode for the Zoom link is 538628.",
 * "Passcode: 538628", "Meeting ID: 852 8201 1101"), and the same text with the meeting details taken out (an open offer must not reveal
 * the meeting, so they live in the meeting fields only). A passcode must hold a digit, so a word ("for", "required") is never taken. A
 * building's "access code" is not a meeting passcode and is not read. Pure.
 */

const URL_ANYWHERE = /https?:\/\/[^\s<>"']+/gi;
export const PASSCODE_PATTERN = /\b(?:pass[ \t-]*code|password)\b(?:[ \t]+(?:for|to|of|on)\b[^.\n:]{0,40}?)?[ \t]*(?:\bis\b|[:=–-])?[ \t]*:?[ \t]*(?=[A-Za-z0-9!@#$%^&*._-]*\d)([A-Za-z0-9!@#$%^&*._-]{3,24})/i;
const MEETING_ID = /\bMeeting[ \t]*ID\b[ \t]*(?:\bis\b|[:#=-])?[ \t]*:?[ \t]*(\d[\d \t-]{6,}\d)/i;
const TRAILING = /[.,;:)!?]+$/;
// What is left when a note only held the meeting ("Join here", "The ."): not worth showing.
const FILLER = /\b(?:the|a|an|for|is|are|to|of|on|here|join|link|zoom|teams|webex|meeting|meetings?|call|passcode|password|id|info|information|details|virtual|online|video|use|click|below|above|this)\b/gi;

export interface MeetingCodes {
  meetingId: string | null;
  passcode: string | null;
}

export function meetingCodesFrom(text: string | null | undefined): MeetingCodes {
  const value = text ?? "";
  const passcode = value.match(PASSCODE_PATTERN)?.[1]?.replace(TRAILING, "") ?? null;
  const meetingId = value.match(MEETING_ID)?.[1]?.replace(/[ \t]+/g, " ").trim() ?? null;
  return { meetingId, passcode: passcode && /\d/.test(passcode) && passcode.length >= 3 ? passcode : null };
}

/** The text without links, meeting IDs and passcodes; null when nothing worth reading is left. */
export function withoutMeetingDetails(text: string | null | undefined): string | null {
  const rest = (text ?? "").replace(URL_ANYWHERE, " ").replace(new RegExp(MEETING_ID.source, "gi"), " ").replace(new RegExp(PASSCODE_PATTERN.source, "gi"), " ");
  const tidy = rest.replace(/[ \t]+/g, " ").replace(/\s+([.,;:!?])/g, "$1").replace(/^[\s,;:\-–—.]+|[\s,;:\-–—]+$/g, "").trim();
  const residue = tidy.replace(FILLER, "").replace(/[^A-Za-z0-9]+/g, "");
  return residue.length < 4 ? null : tidy;
}
