import {
  EMPTY_VALUE,
  SRN_PATTERNS,
  TIME_FRAGMENT,
  cleanValue,
  labelPattern,
  normalizeEmailText,
  sanitizeSrn,
  to24HourTime,
  toIsoDate,
} from "@/lib/odhhEmailParser";
import type { WallClockLeg } from "@/lib/travelWindows";

/**
 * Parser for ODHH "SERVICE VERIFICATION" emails: the state's own receipt for a finished appointment, which acts as
 * the timesheet. Pure functions, no I/O. The AWS Lambda detects the type and may extract the same fields; the server
 * re-reads the raw email with this parser and uses the Lambda's values only to fill gaps.
 */

export type IntakeType = "job_offer" | "timesheet";

/** The phrase that marks a service verification (case-sensitive, as ODHH prints it). */
const VERIFICATION_MARKER = /SERVICE VERIFICATION/;

export function looksLikeServiceVerification(rawContent: string): boolean {
  return VERIFICATION_MARKER.test(normalizeEmailText(rawContent));
}

/** The sender's `type` when valid, otherwise inferred from the email text (so an older Lambda keeps working). */
export function resolveIntakeType(declared: unknown, rawContent: string): IntakeType {
  if (declared === "job_offer" || declared === "timesheet") return declared;
  return looksLikeServiceVerification(rawContent) ? "timesheet" : "job_offer";
}

/** Values the Lambda extracted itself (all optional, all untrusted strings). */
export interface VerificationHints {
  srn?: unknown;
  actualStartTime?: unknown;
  actualEndTime?: unknown;
  totalMiles?: unknown;
  otherFees?: unknown;
  serviceComplete?: unknown;
  cancellation?: unknown;
  cancelledBy?: unknown;
  comments?: unknown;
}

export interface ParsedServiceVerification {
  srn: string | null;
  /** Date written in the start value, as yyyy-MM-dd, when it has one. */
  startDate: string | null;
  /** 24-hour "HH:mm". */
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  /**
   * The appointment's day from the report's own "BOOKING Appointment Date and Time" line (yyyy-MM-dd). The actual times carry no
   * date, so this is the day they are read on; without it they would take the job's stored day, which can differ.
   */
  bookingDate: string | null;
  /** Total miles; 0 when the email says none. Null when not found. */
  totalMiles: number | null;
  /** Other fees as written (for the record), and the dollar amount when one is given. */
  otherFeesText: string | null;
  otherFeesAmount: number | null;
  /** "Service Complete - No" -> false. Null when the email does not say. */
  serviceComplete: boolean | null;
  /** The cancellation line as written ("Cancellation By State Employee"), and who cancelled ("State Employee"). */
  cancellation: string | null;
  cancelledBy: string | null;
  /** The state's free-text comment (single line). Staff-only: it is never put in a notification or email. */
  comments: string | null;
  /** The interpreter the report is about, from "Interpreter: 42 - Nivia Crest (NIC)": the state's id, the name, the credentials. */
  interpreterId: string | null;
  interpreterName: string | null;
  interpreterCredentials: string | null;
  /** Every travel leg the report fills in ("Travel Start Time" / "Travel End Time", there and back), in order; empty when none. */
  travel: WallClockLeg[];
}

const ACTUAL_START = labelPattern(["Actual[ \\t]+Start(?:[ \\t]+Time)?", "Actual[ \\t]+Time[ \\t]+In"]);
const ACTUAL_END = labelPattern(["Actual[ \\t]+End(?:[ \\t]+Time)?", "Actual[ \\t]+Stop(?:[ \\t]+Time)?", "Actual[ \\t]+Time[ \\t]+Out"]);
const MILEAGE = labelPattern([
  "Total[ \\t]+Mile(?:s|age)",
  "To[ \\t]+Mile(?:s|age)",
  "Travel[ \\t]+Mile(?:s|age)",
  "Mile(?:s|age)",
]);
// "BOOKING Appointment Date and Time: 10/15/2026 4:00:00 PM - 10/15/2026 5:30:00 PM": the first date is the booked day.
const BOOKING = labelPattern(["BOOKING[ \\t]+Appointment[ \\t]+Date(?:[ \\t]+and[ \\t]+Time)?"]);
const OTHER_FEES = labelPattern(["Other[ \\t]+Fee(?:s|\\(s\\))", "Additional[ \\t]+Fee(?:s|\\(s\\))"]);

// "Service Complete - No" | "Service Complete: Yes" | "Service Completed? no"
const SERVICE_COMPLETE = /^[ \t]*Service[ \t]+Complete(?:d)?[ \t]*[-:?–—]+[ \t]*(yes|no|y|n|true|false)\b/im;
// "Cancellation By State Employee": group 1 is the whole line, group 2 who cancelled.
const CANCELLED_BY = /^[ \t]*(Cancell?ation[ \t]+by\b[ \t]*[-:–—]?[ \t]*(.*?))[ \t]*$/im;
// "Cancellation: Late" | "Cancellation Status: Cancelled"
const CANCELLATION_FIELD = labelPattern(["Cancell?ation(?:[ \\t]+(?:Status|Type))?"]);
// "Comments:cancelled 10/8 8 am" (no space after the colon is fine)
const COMMENTS = labelPattern(["Comments?"]);
const MAX_COMMENTS_LENGTH = 1000;

// "Interpreter: 42 - Nivia Crest (NIC)" (the line under APPOINTMENT INFORMATION). Not "Interpreter Signature" or "Interpreter Agency".
const INTERPRETER_LINE = labelPattern(["Interpreter"]);
// "42 - Nivia Crest (NIC)" | "9999 - Name (CI , CT )" | "Name (NIC)" (no id)
const INTERPRETER_VALUE = /^(?:(\d{1,8})[ \t]*[-–—][ \t]*)?(.+?)[ \t]*(?:\(([^()]*)\))?$/;
const MAX_INTERPRETER_NAME = 100;

// The report lists "Travel Start Time:" / "Travel End Time:" once per leg (there, then back); an unused leg is left blank.
const TRAVEL_START_ALL = /^[ \t]*Travel[ \t]+Start(?:[ \t]+Time)?[ \t]*:[ \t]*(.*?)[ \t]*$/gim;
const TRAVEL_END_ALL = /^[ \t]*Travel[ \t]+(?:End|Stop)(?:[ \t]+Time)?[ \t]*:[ \t]*(.*?)[ \t]*$/gim;

const MAX_MILES = 2000;
const MAX_FEES = 10000;
const DATE_IN_VALUE = /(\d{1,2}\/\d{1,2}\/\d{2,4})/;
const TIME_IN_VALUE = new RegExp(`(${TIME_FRAGMENT})`);

const asText = (value: unknown): string | undefined => (typeof value === "string" ? value : typeof value === "number" ? String(value) : undefined);

/** "12/15/2026 8:00 AM" | "8:00 AM" -> { date: "2026-12-15" | null, time: "08:00" | null } */
function parseDateTimeValue(value: string | null): { date: string | null; time: string | null } {
  if (!value) return { date: null, time: null };
  const dateText = value.match(DATE_IN_VALUE)?.[1];
  const timeText = value.match(TIME_IN_VALUE)?.[1];
  return { date: dateText ? toIsoDate(dateText) : null, time: timeText ? to24HourTime(timeText) : null };
}

/** The filled-in travel legs: the Nth start paired with the Nth end; a leg missing either time is left out. */
function parseTravelLegs(text: string): WallClockLeg[] {
  const starts = Array.from(text.matchAll(TRAVEL_START_ALL), (m) => parseDateTimeValue(cleanValue(m[1])));
  const ends = Array.from(text.matchAll(TRAVEL_END_ALL), (m) => parseDateTimeValue(cleanValue(m[1])));
  const legs: WallClockLeg[] = [];
  for (let i = 0; i < Math.min(starts.length, ends.length); i += 1) {
    const s = starts[i];
    const e = ends[i];
    if (s.time && e.time) legs.push({ startDate: s.date, startTime: s.time, endDate: e.date, endTime: e.time });
  }
  return legs;
}

function parseMiles(value: string | null): number | null {
  if (!value) return null;
  if (EMPTY_VALUE.test(value)) return 0;
  const number = value.replace(/,/g, "").match(/\d+(?:\.\d+)?/)?.[0];
  if (!number) return null;
  const miles = Number(number);
  return Number.isFinite(miles) && miles >= 0 && miles <= MAX_MILES ? Math.round(miles * 10) / 10 : null;
}

function parseFees(value: string | null): { text: string | null; amount: number | null } {
  if (!value) return { text: null, amount: null };
  if (EMPTY_VALUE.test(value)) return { text: null, amount: 0 };
  const number = value.replace(/,/g, "").match(/\d+(?:\.\d{1,2})?/)?.[0];
  const amount = number === undefined ? null : Number(number);
  return { text: value.slice(0, 100), amount: amount !== null && Number.isFinite(amount) && amount >= 0 && amount <= MAX_FEES ? amount : null };
}

/** true/false from "Yes"/"No"-style text or a real boolean; null for anything else. */
function toYesNo(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  const answer = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (["yes", "y", "true"].includes(answer)) return true;
  if (["no", "n", "false"].includes(answer)) return false;
  return null;
}

/** Free text from the email, whitespace flattened and capped. Control characters never survive. */
const longText = (value: string | null | undefined): string | null => {
  const cleaned = (value ?? "").replace(/[\u0000-\u001F\u007F]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_COMMENTS_LENGTH);
  return cleaned.length > 0 ? cleaned : null;
};

export function parseServiceVerification(rawContent: string, hints: VerificationHints = {}): ParsedServiceVerification {
  const text = normalizeEmailText(rawContent);
  const pick = (pattern: RegExp, hint: unknown): string | null => cleanValue(text.match(pattern)?.[1]) ?? cleanValue(asText(hint));

  let srn: string | null = null;
  for (const pattern of SRN_PATTERNS) {
    srn = sanitizeSrn(text.match(pattern)?.[1]);
    if (srn) break;
  }
  srn = srn ?? sanitizeSrn(cleanValue(asText(hints.srn)) ?? undefined);

  const start = parseDateTimeValue(pick(ACTUAL_START, hints.actualStartTime));
  const end = parseDateTimeValue(pick(ACTUAL_END, hints.actualEndTime));
  const fees = parseFees(pick(OTHER_FEES, hints.otherFees));

  const interpreter = parseInterpreterLine(cleanValue(text.match(INTERPRETER_LINE)?.[1]));
  const cancelledLine = text.match(CANCELLED_BY);
  const cancellation = cleanValue(cancelledLine?.[1]) ?? cleanValue(text.match(CANCELLATION_FIELD)?.[1]) ?? cleanValue(asText(hints.cancellation));
  const cancelledBy = cleanValue(cancelledLine?.[2]) ?? cleanValue(asText(hints.cancelledBy));

  return {
    srn,
    startDate: start.date,
    startTime: start.time,
    endDate: end.date,
    endTime: end.time,
    bookingDate: parseDateTimeValue(cleanValue(text.match(BOOKING)?.[1])).date,
    totalMiles: parseMiles(pick(MILEAGE, hints.totalMiles)),
    otherFeesText: fees.text,
    otherFeesAmount: fees.amount,
    serviceComplete: toYesNo(text.match(SERVICE_COMPLETE)?.[1]) ?? toYesNo(hints.serviceComplete),
    cancellation,
    cancelledBy,
    comments: longText(text.match(COMMENTS)?.[1]) ?? longText(asText(hints.comments)),
    interpreterId: interpreter.id,
    interpreterName: interpreter.name,
    interpreterCredentials: interpreter.credentials,
    travel: parseTravelLegs(text),
  };
}

/** The id, name and credentials in the report's "Interpreter:" line; all null when the line is missing or unreadable. */
export function parseInterpreterLine(value: string | null): { id: string | null; name: string | null; credentials: string | null } {
  const match = value ? INTERPRETER_VALUE.exec(value.replace(/\s+/g, " ").trim()) : null;
  const name = match?.[2] ? match[2].replace(/[\u0000-\u001F\u007F]+/g, " ").trim().slice(0, MAX_INTERPRETER_NAME) : "";
  if (!match || name === "" || EMPTY_VALUE.test(name)) return { id: null, name: null, credentials: null };
  const credentials = match[3] ? match[3].replace(/\s*,\s*/g, ", ").replace(/\s+/g, " ").trim().slice(0, 60) : "";
  return { id: match[1] ?? null, name, credentials: credentials || null };
}

const NAME_SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv"]);
export const nameTokens = (name: string): string[] =>
  name.normalize("NFKC").toLowerCase().replace(/[.,;:'"()]/g, " ").split(/\s+/).filter((t) => t !== "" && !NAME_SUFFIXES.has(t));

/**
 * Is the name in the report the same person as this roster name? Same first and last name, ignoring capitals, punctuation
 * and suffixes (Jr / III): "William Ross" is "William Ross III". A first name alone never matches, so two people who share
 * one can't be confused. Pure.
 */
export function sameInterpreterName(reportName: string | null | undefined, candidate: string | null | undefined): boolean {
  if (!reportName || !candidate) return false;
  const a = nameTokens(reportName);
  const b = nameTokens(candidate);
  if (a.length < 2 || b.length < 2) return a.length > 0 && a.join(" ") === b.join(" ");
  return a[0] === b[0] && a[a.length - 1] === b[b.length - 1];
}

/** The state reports the service did not happen (not completed, or cancelled): actual times may legitimately be empty. */
export const reportsNoService = (parsed: ParsedServiceVerification): boolean => parsed.serviceComplete === false || parsed.cancellation !== null;

/**
 * Names of the required fields that could not be read (SRN, start and end time). Empty when usable. A receipt that
 * reports no service (cancelled / not completed) only needs the SRN: nothing was worked, so there may be no times.
 */
export function missingVerificationFields(parsed: ParsedServiceVerification): string[] {
  const missing: string[] = [];
  if (!parsed.srn) missing.push("srn");
  if (reportsNoService(parsed)) return missing;
  if (!parsed.startTime) missing.push("actualStartTime");
  if (!parsed.endTime) missing.push("actualEndTime");
  return missing;
}
