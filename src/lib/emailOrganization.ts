import { isRealOrganization } from "@/lib/requestSummary";
import { isStateProgram } from "@/lib/stateJob";
import { looksLikeOrganization } from "@/lib/stateOrganization";

/**
 * The organization an offer email may name ("Seattle Children's Hospital", "DVR", "WASILC", "DCYF"). The request's organization
 * fields hold whatever staff or a form wrote, and on older jobs the billing field holds a contact's NAME, an email or a phone
 * number, none of which may go in an email. So a value is used only when it looks like a clean organization name:
 *  - it names an organization (a word such as Hospital, Clinic, University, Services) or is a known agency acronym or health system;
 *  - it holds no email address, link, phone number or number of 4 or more digits;
 *  - it is not a funding-program placeholder ("WA ODHH") and is not longer than 100 characters.
 * Anything else, including a bare two-word name such as a person's, gives null and the email simply has no Organization row. Pure.
 */

/** Agencies written as acronyms (whole words, upper case) and health systems whose name has no organization word. */
const ACRONYMS = "DVR|DSHS|DCYF|WASILC|DSB|ODHH|HCA|DOC|DOH|OSPI|ESD|DDA|ALTSA|BHA|WSU|UW|UWMC|LNI|L&I";
const KNOWN_ACRONYMS = new RegExp(`\\b(?:${ACRONYMS})\\b`);
const KNOWN_SYSTEMS = /\b(?:kaiser|permanente|harborview|multicare|overlake|virginia mason)\b/i;
const MAX_LENGTH = 100;

const cleaned = (value: unknown): string =>
  (typeof value === "string" ? value : "").replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").replace(/^["'\s]+|["'\s]+$/g, "");

/** The organization when it is safe to email, else null. */
export function sanitizeOrganization(value: unknown): string | null {
  const text = cleaned(value);
  if (text.length < 2 || text.length > MAX_LENGTH || !isRealOrganization(text)) return null;
  if (/@|https?:|www\.|\.(?:com|org|net|gov|edu)\b/i.test(text)) return null;
  if ((text.match(/\d/g)?.length ?? 0) >= 4) return null;
  const named = looksLikeOrganization(text) || KNOWN_ACRONYMS.test(text) || KNOWN_SYSTEMS.test(text);
  return named ? text : null;
}

/** The agencies a state form names by code: the known acronyms plus billing-only codes. Upper case, as the state writes them. */
const AGENCY = `${ACRONYMS}|SCC|WSH|DOL`;
/** A known agency as the whole piece, with at most a one-word branch: DVR, L&I, DOL-Lakewood. */
const AGENCY_PIECE = new RegExp(`^(?:${AGENCY})(?:-[A-Z][a-z]+)?$`);
/** A known agency opening a longer piece ("DVR Access for Employees", "DVR John Smith", "DOL-Port Angeles"): only the agency shows. */
const LEADING_AGENCY = new RegExp(`^(${AGENCY})(?=[\\s-])`);
/** Words an organization's name ends with (lib/stateOrganization.ts's list, without its agency acronyms) and health systems. */
const ORG_WORD =
  "hospital|clinic|center|centre|medical|health|healthcare|university|college|school|district|department|dept|services|court|courts|office|division|agency|county|foundation|academy|institute|library|children'?s|inc|llc";
const ENDS_AS_ORGANIZATION = new RegExp(`\\b(?:${ORG_WORD}|permanente|harborview|multicare|overlake|virginia mason)\\.?$`, "i");
/** "Department of Licensing", "University of Washington", "Office of the Deaf and Hard of Hearing". */
const OF_NAME = new RegExp(`^(?:${ORG_WORD})\\s+of\\b`, "i");
/** A person in the piece: a title or credential, or words that come with a person's name (attn, at, patient, visit, ...). */
const PERSON_MARKER = /\b(?:dr|mr|mrs|ms|mx|miss|attn|attention|at|patient|client|appt|appointment|visit|contact|counselor|re|md|rn|lmhc|phd|licsw|arnp)\b/i;
const CONTACT_DETAIL = /@|https?:|www\.|\.(?:com|org|net|gov|edu)\b/i;
/** Where the field is split: line breaks and tabs, spaced dashes, and , ; : | / ( ) [ ]. */
const SEPARATOR = /[\n\r\t,;:|/()[\]]|\s-\s/;

/** What one piece may show: a known agency (only the agency, when it opens a longer piece), an organization's name, or nothing. */
function shownPiece(piece: string): { value: string; agency: boolean } | null {
  if (AGENCY_PIECE.test(piece)) return { value: piece, agency: true };
  const lead = piece.match(LEADING_AGENCY);
  if (lead) return { value: lead[1], agency: true };
  const named = (ENDS_AS_ORGANIZATION.test(piece) || OF_NAME.test(piece)) && !PERSON_MARKER.test(piece);
  return named && !CONTACT_DETAIL.test(piece) && !/\d/.test(piece) ? { value: piece, agency: false } : null;
}

/**
 * The form's "Billing Organization Name" as an email may show it (Josie, 2026-12-14; tightened by the review): the organization as written
 * ("Seattle Children's", "Sound Mental Health", "DOL-Lakewood", "Olympic College"). The field is split at line breaks, spaced dashes and
 * , ; : | / ( ) [ ], and each piece shows only:
 *  - a KNOWN agency code (DVR, DSB, DOL, ...), with at most a one-word branch ("DOL-Lakewood"); when the code opens a longer piece, the code
 *    alone ("DVR John Smith" and "DVR Access for Employees" read "DVR");
 *  - or an organization's name: it ends with an organization word ("... Health", "... College", "... Children's") or reads "Department
 *    of ...", and has no digit, no contact detail, and no title, credential or word that comes with a person (Dr., MD, attn, at, patient).
 * When the first piece shown is an agency, that agency is the name (the state's "- DVR - DVR Access for Employees" reads "DVR"); otherwise
 * the names shown are joined with " - ". Null when nothing is left, only a placeholder ("WA ODHH"), or over 100 characters. Pure.
 */
export function billingOrganizationName(value: unknown): string | null {
  const text = (typeof value === "string" ? value : "").replace(/[‘’]/g, "'").replace(/[‐‑‒–—−]/g, "-").replace(/\bc\s*\/\s*o\b/gi, " attn ");
  const shown = text
    .split(SEPARATOR)
    .map((piece) => shownPiece(cleaned(piece).replace(/^[-\s]+|[-\s]+$/g, "")))
    .filter((piece): piece is { value: string; agency: boolean } => piece !== null && isRealOrganization(piece.value));
  if (shown.length === 0) return null;
  const name = shown[0].agency ? shown[0].value : Array.from(new Set(shown.map((piece) => piece.value))).join(" - ");
  return name.length <= MAX_LENGTH ? name : null;
}

/**
 * A STATE job's billing organization for the Program row of the offer and booking confirmation emails only (security.md):
 * billingOrganizationName of the form's "Billing Organization Name". Null (Program keeps its fixed label, "WA ODHH") otherwise.
 */
export function billingOrganizationOf(requestData: unknown, program: string): string | null {
  return isStateProgram(program) ? billingOrganizationName(asLoose(asLoose(requestData).requester).billOrg) : null;
}

type Loose = Record<string, unknown>;
const asLoose = (value: unknown): Loose => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : {});

/**
 * The request's organization for an offer email: the billing organization, else the requester's organization, whichever is the first
 * that passes sanitizeOrganization (so a contact's name in the billing field falls through to the organization).
 */
export function emailOrganization(requestData: unknown): string | null {
  const requester = asLoose(asLoose(requestData).requester);
  for (const candidate of [requester.billOrg, requester.org]) {
    const safe = sanitizeOrganization(candidate);
    if (safe) return safe;
  }
  return null;
}
