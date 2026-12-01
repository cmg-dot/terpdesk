import { createHash, randomInt } from "node:crypto";

/**
 * The code an interpreter types to ask to join an agency. Pure apart from the random source. SERVER ONLY (node:crypto). A code is kept
 * only as its SHA-256; approving the request, not knowing the code, is what grants anything. Two kinds: a random one (about 59 bits,
 * shown to staff once) and one the agency chooses (for example ASLPRO-JOIN), which is easier to remember and to guess, so it has a
 * minimum length and a list of codes it may not be. Both are typed, stored and looked up through the same normalization.
 */

/** No 0/O, 1/I/L or U: nothing that reads as another character when typed from a message or read aloud. */
export const JOIN_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const JOIN_CODE_LENGTH = 12;
export const JOIN_CODE_TTL_DAYS = 180;
/** A code the agency chooses is meant to be handed out for a long time, so it lasts a year (renewing it is one click, or the seed script). */
export const CUSTOM_JOIN_CODE_TTL_DAYS = 365;
export const MIN_CODE_LENGTH = 8;
export const MAX_CODE_LENGTH = 32;
export const MAX_WRONG_CODES = 5;
export const WRONG_CODE_WINDOW_MS = 15 * 60 * 1000;

const GROUP = 4;
const TYPED_LIMIT = 80;
const VALID = new RegExp(`^[A-Z0-9]{${MIN_CODE_LENGTH},${MAX_CODE_LENGTH}}$`);
/** Retired and obvious codes: refused wherever they appear inside a code someone chooses. */
const BLOCKED_PARTS = ["NORTH123", "PASSWORD", "QWERTY", "LETMEIN", "ADMIN123", "12345678", "87654321", "123456789", "987654321"];

/** "ABCD-EFGH-JKMN" (about 59 random bits). */
export function generateJoinCode(): string {
  const chars = Array.from({ length: JOIN_CODE_LENGTH }, () => JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)]).join("");
  return chars.replace(new RegExp(`(.{${GROUP}})(?=.)`, "g"), "$1-");
}

/** What was typed, upper-cased with spaces and hyphens removed; null when it cannot be a code (8 to 32 letters or numbers). */
export function normalizeJoinCode(raw: unknown): string | null {
  const text = typeof raw === "string" && raw.length <= TYPED_LIMIT ? raw.replace(/[\s-]/g, "").toUpperCase() : "";
  return VALID.test(text) ? text : null;
}

export const hashJoinCode = (normalized: string): string => createHash("sha256").update(normalized).digest("hex");

const steps = (text: string): boolean => {
  const gaps = new Set(Array.from(text.slice(1), (c, i) => c.charCodeAt(0) - text.charCodeAt(i)));
  return gaps.size === 1 && (gaps.has(1) || gaps.has(-1));
};

/** Too obvious to use: a retired or common code inside it, only numbers, a plain run (ABCDEFGH, 87654321), or fewer than 4 different characters. */
function isEasyToGuess(normalized: string): boolean {
  return BLOCKED_PARTS.some((part) => normalized.includes(part)) || !/[A-Z]/.test(normalized) || steps(normalized) || new Set(normalized).size < 4;
}

export type CustomCodeCheck = { ok: true; normalized: string; display: string } | { ok: false; error: string };

/** A code staff want to use, checked, with the form staff are shown (capitals, single hyphens) and the form that is stored. */
export function checkCustomJoinCode(raw: unknown): CustomCodeCheck {
  if (typeof raw !== "string" || raw.trim() === "") return { ok: false, error: "Enter the code you want to use." };
  if (raw.length > TYPED_LIMIT || !/^[A-Za-z0-9\s-]+$/.test(raw)) return { ok: false, error: raw.length > TYPED_LIMIT ? `Use ${MAX_CODE_LENGTH} letters or numbers at most.` : "Use letters, numbers and hyphens only." };
  const letters = raw.replace(/[\s-]/g, "").toUpperCase();
  if (letters.length < MIN_CODE_LENGTH) return { ok: false, error: `Use at least ${MIN_CODE_LENGTH} letters or numbers.` };
  if (letters.length > MAX_CODE_LENGTH) return { ok: false, error: `Use ${MAX_CODE_LENGTH} letters or numbers at most.` };
  if (isEasyToGuess(letters)) return { ok: false, error: "Choose a code that is harder to guess." };
  const display = raw.trim().toUpperCase().replace(/[\s-]+/g, "-").replace(/^-|-$/g, "");
  return { ok: true, normalized: letters, display };
}
