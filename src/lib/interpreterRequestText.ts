/**
 * The state form's "Specific Interpreter Requested" (and the request form's Preferred interpreter) may ask NOT to book someone ("Please do
 * not book Michelle Fuller.", "Do not book: Michelle Fuller", "Michelle Fuller - do not book", "Michelle Fuller (do not book)", "Michelle
 * Fuller should not be booked", "DNB Michelle Fuller", "Anyone but ...", "Kimberly Page, not Michelle Fuller"). This splits the text into
 * the interpreter asked for and the names not to book, so a do-not-book is never read as a request (lib/clientRequested.ts).
 * After an explicit "do not book / send / schedule / assign" or "DNB", a name may be written in lower case; after a bare "no" / "not" /
 * "avoid" it must be capitalised. Text with a negative word but no name ("No preference") stays the request as written. Pure.
 */

const VERB = String.raw`(?:book|send|schedule|assign|use)`;
const EXPLICIT = String.raw`(?:please\s+)?(?:do\s+not|don['’]?t|dont|never)\s+${VERB}`;
/** "Please do not book: Michelle Fuller", "DNB Michelle Fuller". */
const LEADING = new RegExp(String.raw`^\s*(?:${EXPLICIT}|DNB)\b\s*:?\s*(?:the\s+)?(?:interpreter\s+)?(.+)$`, "i");
/** "Michelle Fuller - do not book", "Michelle Fuller (do not book)", "Michelle Fuller should not be booked". */
const TRAILING = new RegExp(String.raw`^(.+?)\s*[-–—:,(]?\s*(?:${EXPLICIT}|DNB|(?:should|must)\s+not\s+be\s+(?:booked|sent|scheduled|assigned))\b[\s.)!]*$`, "i");
const CUE = /\b(?:please\s+)?(?:do\s+not|don['’]?t|dont|never|avoid|anyone\s+(?:but|except)|except(?:\s+for)?|exclude|not|no)\b/i;
const LEADING_VERBS = /^\s*(?:(?:want|use|book|schedule|send|assign|have|to|be|booked|scheduled|sent|assigned)\s+)*(?:the\s+)?(?:interpreter\s+)?/i;
const POLITE = /\b(?:please|thanks?|thank\s+you)\b/gi;
const NAME_LIST_SPLIT = /\s*(?:,|;|\/|&|\band\b|\bor\b|\bnor\b)\s*/i;
const NOT_A_NAME = new Set(["anyone", "interpreter", "interpreters", "female", "male", "preference", "none", "please", "thanks", "you", "same", "one"]);
const PARTICLE = /^(?:de|da|del|della|di|du|la|le|van|von|der|den|st\.?|y|bin|al)$/i;
const WORD = /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’.-]*$/;

const trimPunctuation = (value: string): string => value.replace(/^[\s,;:.\-–—"'()]+|[\s,;:.\-–—"'()!?]+$/g, "");

/** One to four words, each capitalised (lower-case particles allowed: "Maria de la Cruz"), or, when `anyCase`, all lower case too. */
export const isNameLike = (value: string, anyCase = false): boolean => {
  const words = value.trim().split(/\s+/).filter(Boolean);
  if (words.length < 1 || words.length > 4 || words.some((w) => !WORD.test(w) || NOT_A_NAME.has(w.toLowerCase()))) return false;
  const capitalised = words.every((w, i) => /^[A-ZÀ-ÖØ-Þ]/.test(w) || (i > 0 && PARTICLE.test(w)));
  return capitalised || (anyCase && words.every((w) => w === w.toLowerCase()));
};

const namesIn = (text: string, anyCase: boolean): string[] =>
  trimPunctuation(text.replace(POLITE, " ").replace(/\s+/g, " "))
    .split(NAME_LIST_SPLIT)
    .map(trimPunctuation)
    .filter((name) => isNameLike(name, anyCase));

export interface InterpreterRequest {
  requested: string | null;
  doNotBook: string[];
}

export function splitInterpreterRequest(text: string | null | undefined): InterpreterRequest {
  const whole = (text ?? "").trim();
  if (!whole) return { requested: null, doNotBook: [] };
  for (const pattern of [LEADING, TRAILING]) {
    const found = pattern.exec(whole)?.[1];
    const names = found ? namesIn(found, true) : [];
    if (names.length > 0) return { requested: null, doNotBook: names };
  }
  const cue = CUE.exec(whole);
  if (!cue) return { requested: whole, doNotBook: [] };
  const doNotBook = namesIn(whole.slice(cue.index + cue[0].length).replace(LEADING_VERBS, ""), false);
  if (doNotBook.length === 0) return { requested: whole, doNotBook: [] };
  const before = trimPunctuation(whole.slice(0, cue.index).replace(POLITE, " "));
  return { requested: before || null, doNotBook };
}
