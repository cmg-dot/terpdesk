/**
 * The state form's "Specific Interpreter Requested" (and the request form's Preferred interpreter) may ask NOT to book someone ("Please do
 * not book Michelle Fuller.", "Anyone but ...", "Kimberly Page, not Michelle Fuller"). This splits the text into the interpreter asked for
 * and the names not to book, so a do-not-book is never read as a request (lib/clientRequested.ts). A name is one to four words that each
 * start with a capital letter; text with a negative word but no such name ("No preference") stays the request as written. Pure.
 */

const CUE = /\b(?:please\s+)?(?:do\s+not|don['’]?t|dont|never|avoid|anyone\s+(?:but|except)|except(?:\s+for)?|exclude|not|no)\b/i;
const LEADING_VERBS = /^\s*(?:(?:want|use|book|schedule|send|assign|have|to|be|booked|scheduled|sent|assigned)\s+)*(?:the\s+)?(?:interpreter\s+)?/i;
const POLITE = /\b(?:please|thanks?|thank\s+you)\b/gi;
const NAME_LIST_SPLIT = /\s*(?:,|;|\/|&|\band\b|\bor\b|\bnor\b)\s*/i;
const NOT_A_NAME = new Set(["anyone", "interpreter", "interpreters", "female", "male", "preference", "none", "please", "thanks", "you", "same", "one"]);

const trimPunctuation = (value: string): string => value.replace(/^[\s,;:.\-–—"'()]+|[\s,;:.\-–—"'()!?]+$/g, "");

export const isNameLike = (value: string): boolean => {
  const words = value.trim().split(/\s+/).filter(Boolean);
  return words.length >= 1 && words.length <= 4 && words.every((w) => /^[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÖØ-öø-ÿ'’.-]*$/.test(w) && !NOT_A_NAME.has(w.toLowerCase()));
};

export interface InterpreterRequest {
  requested: string | null;
  doNotBook: string[];
}

export function splitInterpreterRequest(text: string | null | undefined): InterpreterRequest {
  const whole = (text ?? "").trim();
  if (!whole) return { requested: null, doNotBook: [] };
  const cue = CUE.exec(whole);
  if (!cue) return { requested: whole, doNotBook: [] };
  const after = trimPunctuation(whole.slice(cue.index + cue[0].length).replace(LEADING_VERBS, "").replace(POLITE, " ").replace(/\s+/g, " "));
  const doNotBook = after.split(NAME_LIST_SPLIT).map(trimPunctuation).filter(isNameLike);
  if (doNotBook.length === 0) return { requested: whole, doNotBook: [] };
  const before = trimPunctuation(whole.slice(0, cue.index).replace(POLITE, " "));
  return { requested: before || null, doNotBook };
}
