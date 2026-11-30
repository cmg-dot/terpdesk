import { createHash, randomInt } from "node:crypto";

/**
 * The code an interpreter types to ask to join an agency. Pure apart from the random source. SERVER ONLY (node:crypto). The code is
 * shown to staff once and kept only as its SHA-256; approving the request, not knowing the code, is what grants anything.
 */

/** No 0/O, 1/I/L or U: nothing that reads as another character when typed from a message or read aloud. */
export const JOIN_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const JOIN_CODE_LENGTH = 12;
export const JOIN_CODE_TTL_DAYS = 180;
export const MAX_WRONG_CODES = 5;
export const WRONG_CODE_WINDOW_MS = 15 * 60 * 1000;

const GROUP = 4;
const VALID = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`);

/** "ABCD-EFGH-JKMN" (about 59 random bits). */
export function generateJoinCode(): string {
  const chars = Array.from({ length: JOIN_CODE_LENGTH }, () => JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)]).join("");
  return chars.replace(new RegExp(`(.{${GROUP}})(?=.)`, "g"), "$1-");
}

/** What was typed, upper-cased with spaces and hyphens removed; null when it cannot be a code. */
export function normalizeJoinCode(raw: unknown): string | null {
  const text = typeof raw === "string" && raw.length <= 40 ? raw.replace(/[\s-]/g, "").toUpperCase() : "";
  return VALID.test(text) ? text : null;
}

export const hashJoinCode = (normalized: string): string => createHash("sha256").update(normalized).digest("hex");
