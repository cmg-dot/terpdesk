import { formatCents } from "@/lib/billing/money";

/**
 * The optional set-aside: a percentage the interpreter types themselves, applied to the income they collected. Never a tax rate terpDESK
 * picks, never applied to expenses (terpDESK does not decide what is deductible). Whole cents, half up; the year is the sum of its quarters,
 * so the column always adds up. Pure.
 */

export const SET_ASIDE_ERROR = "Enter a percentage from 0 to 100.";

/** basisPoints: hundredths of a percent (25% = 2500), or null when nothing is typed (the set-aside is off). */
export type SetAsideParse = { ok: true; basisPoints: number | null; shown: string } | { ok: false; error: string };

export function parseSetAside(text: string): SetAsideParse {
  const plain = text.replace(/\s+/g, "");
  if (plain === "") return { ok: true, basisPoints: null, shown: "" };
  const number = plain.endsWith("%") ? plain.slice(0, -1) : plain;
  // "22." and ".5" are a decimal being typed (or written short): accepted, so the field never flashes an error on the way to "22.5".
  if (!/^(\d{1,3}(\.\d{0,2})?|\.\d{1,2})$/.test(number)) return { ok: false, error: SET_ASIDE_ERROR };
  const basisPoints = Math.round(Number(number) * 100);
  if (basisPoints > 10000) return { ok: false, error: SET_ASIDE_ERROR };
  return { ok: true, basisPoints, shown: String(basisPoints / 100) };
}

export const setAsideCents = (incomeCents: number, basisPoints: number): number => Math.round((incomeCents * basisPoints) / 10000);

/** The sum of each quarter's own set-aside; null when any quarter's income could not be read. */
export function yearSetAsideCents(quarterIncome: readonly (number | null)[], basisPoints: number): number | null {
  if (quarterIncome.some((cents) => cents === null)) return null;
  return quarterIncome.reduce<number>((sum, cents) => sum + setAsideCents(cents ?? 0, basisPoints), 0);
}

/** "25% of $4,200.00 collected = $1,050.00" */
export const setAsideSentence = (shown: string, incomeCents: number, basisPoints: number): string =>
  `${shown}% of ${formatCents(incomeCents)} collected = ${formatCents(setAsideCents(incomeCents, basisPoints))}`;
