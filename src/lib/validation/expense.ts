import { z } from "zod";
import { isRealDay } from "@/lib/validation/ceu";

/**
 * What the expense form sends, and the one parse that counts: the browser runs it for instant feedback, the server runs it again. Pure.
 * Money is whole cents from the first moment: the typed text is split, never multiplied as a floating-point number.
 */

export const MAX_EXPENSES = 5000;
export const DESCRIPTION_MAX = 80;
export const MAX_CENTS = 10_000_000;
export const EARLIEST_SPENT_ON = "2000-01-01";
/** Shown under the description field. */
export const DESCRIPTION_HINT = "No client names or PHI";
/** How far from the expense date a related job may be, in days either side. */
export const RELATED_JOB_DAYS = 7;

export const EXPENSE_CATEGORIES = ["parking_tolls", "ceu_training", "equipment", "dues_insurance", "other"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  parking_tolls: "Parking & Tolls",
  ceu_training: "CEU / Training",
  equipment: "Equipment",
  dues_insurance: "Dues & Insurance",
  other: "Other",
};
export const isCategory = (value: string): value is ExpenseCategory => (EXPENSE_CATEGORIES as readonly string[]).includes(value);

/** "18", "$1,250.5" or ".75" as cents (1800, 125050, 75); null when it is not an amount from $0.01 to $100,000. */
export function parseCents(raw: unknown): number | null {
  const text = typeof raw === "string" ? raw.trim().replace(/^\$\s*/, "") : "";
  const match = /^(\d{1,3}(?:,\d{3})+|\d*)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match || (match[1] === "" && match[2] === undefined)) return null;
  const cents = Number(match[1].replace(/,/g, "") || "0") * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return cents >= 1 && cents <= MAX_CENTS ? cents : null;
}

/** A related job as one value: "" (none), "job:<id>" (a personal job) or "request:<id>" (an agency job). */
export interface JobLink {
  personalJobId: string | null;
  requestId: string | null;
}
const LINK = /^(job|request):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
export function parseLink(value: string): JobLink | null {
  if (value === "") return { personalJobId: null, requestId: null };
  const match = LINK.exec(value);
  if (!match) return null;
  return match[1] === "job" ? { personalJobId: match[2], requestId: null } : { personalJobId: null, requestId: match[2] };
}

export const expenseSchema = z.object({
  spentOn: z.string().trim().refine(isRealDay, "Enter the date as a date."),
  category: z.string().refine(isCategory, "Choose a category from the list."),
  amount: z.string().trim().default(""),
  description: z.string().trim().min(1, "Say what it was, or who you paid.").max(DESCRIPTION_MAX, `Use ${DESCRIPTION_MAX} characters or fewer.`),
  link: z.string().trim().default("").refine((v) => parseLink(v) !== null, "Choose one of your own jobs."),
});

export type ExpenseInput = z.input<typeof expenseSchema>;
export type ExpenseField = keyof ExpenseInput;
export type ExpenseFieldErrors = Partial<Record<ExpenseField | "form", string>>;

export interface ExpenseValues extends JobLink {
  spentOn: string;
  category: ExpenseCategory;
  amountCents: number;
  description: string;
}
export type ExpenseParse = { ok: true; data: ExpenseValues; link: string } | { ok: false; error: string; fieldErrors: ExpenseFieldErrors };

const tomorrowUtc = (now: Date): string => new Date(now.getTime() + 86_400_000).toISOString().slice(0, 10);

/** Every problem at once. `now` is only for the "not in the future" check; a day of slack covers a zone ahead of UTC. */
export function parseExpense(input: unknown, now: Date = new Date()): ExpenseParse {
  const parsed = expenseSchema.safeParse(input ?? {});
  const fieldErrors: ExpenseFieldErrors = {};
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as ExpenseField | undefined;
      if (field && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
  }
  const raw = (input ?? {}) as Record<string, unknown>;
  const amountCents = parseCents(raw.amount);
  if (amountCents === null) fieldErrors.amount = "Enter an amount from $0.01 to $100,000, like 18.50.";
  const day = typeof raw.spentOn === "string" ? raw.spentOn.trim() : "";
  if (!fieldErrors.spentOn) {
    if (day < EARLIEST_SPENT_ON) fieldErrors.spentOn = "That date is too far back.";
    else if (day > tomorrowUtc(now)) fieldErrors.spentOn = "Log an expense once you have paid it, not before.";
  }
  if (!parsed.success || amountCents === null || Object.keys(fieldErrors).length > 0) return { ok: false, error: "Please fix the highlighted fields.", fieldErrors };
  const v = parsed.data;
  const link = parseLink(v.link) ?? { personalJobId: null, requestId: null };
  return { ok: true, link: v.link, data: { spentOn: v.spentOn, category: v.category as ExpenseCategory, amountCents, description: v.description, ...link } };
}
