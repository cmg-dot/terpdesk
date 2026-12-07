import { REAL_EMAIL_FRAGMENTS, REAL_NAMES } from "@/lib/marketing/realNames";

/**
 * What a landing-page screenshot may show. The capture script (scripts/marketing/capture.ts) gathers the page's whole text (body, title and
 * every attribute a screen reader or a tooltip could read) and runs these checks before anything is saved; a violation saves nothing.
 * Pure.
 */

export interface Violation {
  rule: string;
  match: string;
}

/** A page with less text than this is an empty state, an error or a login page, not a working screen. */
export const MIN_TEXT_CHARS = 400;
/** The same, for the page's `main` area alone: the sidebar and header of a desktop page are long enough to pass MIN_TEXT_CHARS by themselves. */
export const MIN_MAIN_CHARS = 200;

/** The text a check runs on: the body, the tab title and every alt, title, aria-label, placeholder and input value found on the page. */
export function gatherText(parts: { bodyText: string; title: string; attributes: string[] }): string {
  return [parts.bodyText, parts.title, ...parts.attributes].join("\n");
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const EMAIL = /[A-Z0-9._%+-]+@([A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,})/gi;
/** Personal invoices are Coming soon: the My work "Invoices" tab must not be in a picture. (Billing shows its own "Later" marker in the sidebar.) */
const NOT_LIVE = /\bInvoices\b/;
/** The app's empty-state wording and a zero count of rows: a screen that shows no work is not a screen to show. */
const EMPTY_STATE = /\bno (?:requests|jobs|appointments|records|results|offers|terms|bookings|entries|interpreters|organizations)\b|\bShowing 0 of\b|(?<![\d.])0 (?:records|appointments|requests|jobs)\b/i;
const ERROR = /something went wrong|application error|try again later|this page could not be found|\b404\b/i;

/**
 * `visibleText` is only what is on screen in the picture (the capture script passes it): a feature that is not live yet may sit further down a
 * page, but must not be in the picture.
 */
export function checkCapture(text: string, personaDomain: string, visibleText = "", mainText?: string): Violation[] {
  const out: Violation[] = [];
  if (text.includes("$")) out.push({ rule: "dollar", match: "$" });
  for (const m of Array.from(text.matchAll(/\b(demo|sandbox)\b/gi))) out.push({ rule: "demo-word", match: m[0] });
  for (const m of Array.from(text.matchAll(EMAIL))) if (m[1].toLowerCase() !== personaDomain.toLowerCase()) out.push({ rule: "foreign-email", match: m[0] });
  const lower = text.toLowerCase();
  for (const name of REAL_NAMES) if (new RegExp(`\\b${escape(name)}\\b`, "i").test(text)) out.push({ rule: "real-name", match: name });
  for (const f of REAL_EMAIL_FRAGMENTS) if (lower.includes(f)) out.push({ rule: "real-email-fragment", match: f });
  const err = text.match(ERROR);
  if (err) out.push({ rule: "error-page", match: err[0] });
  if (text.includes("[removed]")) out.push({ rule: "scrubbed-text", match: "[removed]" });
  const notLive = visibleText.match(NOT_LIVE);
  if (notLive) out.push({ rule: "not-live-feature", match: notLive[0] });
  // With the main area given, emptiness is judged on it alone (the page chrome is long on its own).
  const body = (mainText ?? text).trim();
  const empty = body.match(EMPTY_STATE);
  if (empty) out.push({ rule: "empty-state", match: empty[0] });
  if (body.length < (mainText === undefined ? MIN_TEXT_CHARS : MIN_MAIN_CHARS)) out.push({ rule: "empty-page", match: `${body.length} characters` });
  return out;
}
