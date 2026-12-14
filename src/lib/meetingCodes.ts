/**
 * A meeting's passcode and ID as people write them in a note or the state form's Comment ("The passcode for the Zoom link is 538628.",
 * "Passcode: XyzAbc", "Zoom ID: 852 8201 1101", "PIN 538628"), and the same text with the meeting details taken out. Two ways a passcode is
 * read: after a colon ("Passcode: XyzAbc", letters allowed), or in a phrase ("the passcode for the call is 4455"), where it must hold a digit
 * so a word is never taken. Never a door or gate code, a phone number, an ordinal ("2nd") or a placeholder ("none", "sent separately"). Pure.
 */

const URL_ANYWHERE = /https?:\/\/[^\s<>"']+/gi;
const VALUE = "[A-Za-z0-9!@#$%^&*._-]";
const LABEL = String.raw`\b(?:pass[ \t-]*code|password|pin)\b`;
/** "Passcode: XyzAbc": a value straight after a colon or "=". */
const COLON_PASSCODE = new RegExp(String.raw`${LABEL}[ \t]*[:=][ \t]*(${VALUE}{3,24})`, "gi");
/** "the passcode for the Zoom link is 538628": a value that holds a digit, at least 4 long. */
export const PASSCODE_PATTERN = new RegExp(String.raw`${LABEL}(?:[ \t]+(?:for|to|of|on)\b[^.\n:]{0,40}?)?[ \t]*(?:\bis\b|[:=–-])?[ \t]*:?[ \t]*(?=${VALUE}*\d)(${VALUE}{4,24})`, "gi");
const MEETING_ID = /\b(?:(?:Meeting|Zoom|Webinar|Conference)[ \t]+)?ID\b[ \t]*(?:\bis\b|[:#=-])?[ \t]*:?[ \t]*(\d[\d \t-]{6,}\d)/i;
const TRAILING = /[.,;:)!?]+$/;
const PLACEHOLDER = /^(?:none|n\/?a|na|tbd|tba|sent|required|provided|below|above|separately|same|see|to|be|is)$/i;
const PHONE = /^\(?\d{3}\)?[-. ]?\d{3}[-. ]?\d{4}$/;
// A building's code is not the meeting's: "Door passcode is 4455#", "Gate password: 1234".
const PLACE_BEFORE = /\b(?:door|gate|building|lock ?box|keypad|garage|entry|entrance|suite|elevator)\b[^.\n]{0,12}$/i;
// What is left when a sentence only held the meeting ("Join here", "The ."): not worth showing.
const FILLER = /\b(?:the|a|an|for|is|are|to|of|on|here|join|link|zoom|teams|webex|meeting|meetings?|call|passcode|password|pin|id|info|information|details|virtual|online|video|use|click|below|above|this)\b/gi;

export interface MeetingCodes {
  meetingId: string | null;
  passcode: string | null;
  /** The passcode as written, label included ("Passcode: XyzAbc"), so a caller can take it out of the text. */
  passcodeText: string | null;
}

function findPasscode(text: string): { value: string; whole: string } | null {
  for (const pattern of [COLON_PASSCODE, PASSCODE_PATTERN]) {
    pattern.lastIndex = 0;
    for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
      const value = match[1].replace(TRAILING, "");
      if (value.length < 3 || PLACEHOLDER.test(value) || PHONE.test(value)) continue;
      if (PLACE_BEFORE.test(text.slice(0, match.index))) continue;
      pattern.lastIndex = 0;
      return { value, whole: match[0] };
    }
  }
  return null;
}

export function meetingCodesFrom(text: string | null | undefined): MeetingCodes {
  const value = text ?? "";
  const passcode = findPasscode(value);
  const meetingId = value.match(MEETING_ID)?.[1]?.replace(/[ \t]+/g, " ").trim() ?? null;
  return { meetingId, passcode: passcode?.value ?? null, passcodeText: passcode?.whole ?? null };
}

/**
 * The text without the meeting: a sentence that holds a passcode or meeting ID goes whole (no stray "The"), and links are taken out of the
 * rest. Null when nothing worth reading is left.
 */
export function withoutMeetingDetails(text: string | null | undefined): string | null {
  const sentences = (text ?? "").split(/(?<=[.!?])\s+/).filter((sentence) => {
    const codes = meetingCodesFrom(sentence);
    return !codes.passcode && !codes.meetingId;
  });
  const rest = sentences.join(" ").replace(URL_ANYWHERE, " ");
  const tidy = rest.replace(/[ \t]+/g, " ").replace(/\s+([.,;:!?])/g, "$1").replace(/^[\s,;:\-–—.]+|[\s,;:\-–—]+$/g, "").trim();
  const residue = tidy.replace(FILLER, "").replace(/[^A-Za-z0-9]+/g, "");
  return residue.length < 4 ? null : tidy;
}
