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

/** A short code as the state writes it, as the whole piece: DVR, WASILC, L&I, or one with a regional branch (DOL-Lakewood, DOL-Port Angeles). */
const CODE = /^[A-Z][A-Z&]{1,7}(?:-[A-Z][a-z]+(?: [A-Z][a-z]+)?)?$/;
/** Agencies that may open a longer name ("DVR Access for Employees", "DSHS Region 3"): only as its FIRST word, so "Renee Takeuchi DVR" is not one. */
const LEADING_AGENCY = new RegExp(`^(?:${ACRONYMS}|SCC|WSH|DOL)\\b`);
/** Words that make a piece an organization's name (lib/stateOrganization.ts's list, without its agency acronyms, which only count first). */
const ORGANIZATION_WORD =
  /\b(?:hospital|clinic|center|centre|medical|health|healthcare|university|college|school|district|department|dept|services|court|courts|office|division|agency|county|foundation|academy|institute|library|children's|inc|llc)\b/i;
const CONTACT_DETAIL = /@|https?:|www\.|\.(?:com|org|net|gov|edu)\b/i;

/** One piece of the field that names an organization and carries no contact detail or ID-like number. */
const isOrganizationPiece = (piece: string): boolean =>
  isRealOrganization(piece) &&
  !CONTACT_DETAIL.test(piece) &&
  (piece.match(/\d/g)?.length ?? 0) < 4 &&
  (CODE.test(piece) || LEADING_AGENCY.test(piece) || ORGANIZATION_WORD.test(piece) || KNOWN_SYSTEMS.test(piece));

/**
 * The form's "Billing Organization Name" as an email may show it (Josie, 2026-12-14): the organization as written ("Seattle Children's",
 * "Sound Mental Health", "DOL-Lakewood", "Olympic College"), with the state's "- CODE - Description" shape read as its code ("DVR"). The
 * field is split at spaced dashes, commas and brackets, and only the pieces that name an organization are kept, so a contact's name, an
 * email address or a phone number never goes out wherever it sits ("Renee Takeuchi - DVR" reads "DVR"). Null when nothing is left, when
 * only a placeholder ("WA ODHH") is left, or when the name is longer than 100 characters. Pure.
 */
export function billingOrganizationName(value: unknown): string | null {
  const text = cleaned(value).replace(/[‘’]/g, "'").replace(/[–—]/g, "-");
  const pieces = text
    .replace(/^[-\s]+/, "")
    .split(/\s+-\s+|\s*[,()]\s*/)
    .map((piece) => piece.trim())
    .filter(isOrganizationPiece);
  if (pieces.length === 0) return null;
  const name = CODE.test(pieces[0]) ? pieces[0] : pieces.join(" - ");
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
