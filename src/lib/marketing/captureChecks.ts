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

/** The text a check runs on: the body, the tab title and every alt, title, aria-label, placeholder and input value found on the page. */
export function gatherText(parts: { bodyText: string; title: string; attributes: string[] }): string {
  return [parts.bodyText, parts.title, ...parts.attributes].join("\n");
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const EMAIL = /[A-Z0-9._%+-]+@([A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,})/gi;
/** Personal invoices are Coming soon: the My work "Invoices" tab must not be in a picture. (Billing shows its own "Later" marker in the sidebar.) */
const NOT_LIVE = /\bInvoices\b/;
const ERROR = /something went wrong|application error|try again later|this page could not be found|\b404\b/i;

/**
 * `visibleText` is only what is on screen in the picture (the capture script passes it): a feature that is not live yet may sit further down a
 * page, but must not be in the picture.
 */
export function checkCapture(text: string, personaDomain: string, visibleText = ""): Violation[] {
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
  if (text.trim().length < MIN_TEXT_CHARS) out.push({ rule: "empty-page", match: `${text.trim().length} characters` });
  return out;
}
