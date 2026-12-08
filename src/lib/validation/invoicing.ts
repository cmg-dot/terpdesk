import { z } from "zod";
import { MAX_HOURLY_CENTS, MAX_LINES, MAX_MILEAGE_TENTHS, MINIMUM_OPTIONS, PAYMENT_TERMS, ROUNDING_OPTIONS } from "@/lib/invoicing/limits";
import type { PaymentTerms } from "@/lib/invoicing/limits";
import { isRealDay } from "@/lib/validation/ceu";
import { parseCents } from "@/lib/validation/expense";

/**
 * What the invoicing forms send (payers, business details, a draft, a paid date), and the one parse that counts: the browser runs it for
 * instant feedback, the server runs it again. Money is whole cents from the first moment (the typed text is split, never multiplied).
 * Pure.
 */

export type ParseResult<T> = { ok: true; data: T } | { ok: false; error: string; fieldErrors: Record<string, string> };

export const PAYER_HELPER = "Organizations or businesses only. Do not enter individual consumer names.";
export const NAME_MAX = 100;
export const ADDRESS_MAX = 300;
export const ADDRESS_LINES = 5;
export const REFERENCE_MAX = 40;
export const CONTACT_MAX = 150;
export const INSTRUCTIONS_MAX = 300;

const FIX = "Please fix the highlighted fields.";
// Control characters are dropped (a line break is handled by `lines`); a tab becomes a space.
const flat = (v: string): string => v.replace(/\t/g, " ").replace(/[\u0000-\u001F\u007F]/g, "").replace(/ {2,}/g, " ").trim();
const lines = (v: string): string => v.replace(/\r\n?/g, "\n").split("\n").map(flat).filter((l) => l !== "").join("\n");

const text = (max: number, label: string, maxLines = 1) =>
  z.string().default("").transform((v) => (maxLines > 1 ? lines(v) : flat(v))).refine((v) => v.length <= max, `${label} must be ${max} characters or fewer.`)
    .refine((v) => v.split("\n").length <= maxLines, `${label} can be at most ${maxLines} lines.`);

/** Why a payer name is not allowed, or null. Never repeats the name. Organizations only: no email, link, phone number or ID-like number. */
export function payerNameProblem(name: string): string | null {
  if (/@|https?:|www\.|\.(?:com|org|net|gov|edu)\b/i.test(name)) return "Remove the email address or link.";
  if (/\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/.test(name)) return "Remove the phone number.";
  if (/\d{4,}/.test(name)) return "Remove numbers of 4 or more digits. Organizations only, no ID numbers.";
  return null;
}

/** Dollars per mile with up to three decimals ("0.725") as tenths of a cent (725). Blank or 0 is no mileage; null when it is not a rate. */
export function parseMileageRateTenths(raw: string): number | null {
  const textValue = raw.trim().replace(/^\$\s*/, "");
  if (textValue === "") return 0;
  const match = /^(\d{1,2})(?:\.(\d{1,3}))?$/.exec(textValue);
  if (!match) return null;
  const tenths = Number(match[1]) * 1000 + Number((match[2] ?? "").padEnd(3, "0"));
  return tenths <= MAX_MILEAGE_TENTHS ? tenths : null;
}

export interface PayerValues {
  name: string;
  address: string;
  reference: string;
  hourlyCents: number;
  minimumMinutes: number;
  roundingMinutes: number;
  mileageRateTenths: number;
  terms: PaymentTerms;
}

const payerSchema = z.object({
  name: text(NAME_MAX, "The name").refine((v) => v !== "", "Enter the organization's name."),
  address: text(ADDRESS_MAX, "The address", ADDRESS_LINES),
  reference: text(REFERENCE_MAX, "The reference"),
  hourlyRate: z.string().default(""),
  minimumMinutes: z.coerce.number().refine((v) => (MINIMUM_OPTIONS as readonly number[]).includes(v), "Choose a minimum from the list."),
  roundingMinutes: z.coerce.number().refine((v) => (ROUNDING_OPTIONS as readonly number[]).includes(v), "Choose a rounding step from the list."),
  mileageRate: z.string().default(""),
  terms: z.string().refine((v): v is PaymentTerms => (PAYMENT_TERMS as readonly string[]).includes(v), "Choose the payment terms from the list."),
});
/** The payer form's raw values: text, as the fields hold them (the select values arrive as text). */
export interface PayerInput {
  name: string;
  address: string;
  reference: string;
  hourlyRate: string;
  minimumMinutes: string | number;
  roundingMinutes: string | number;
  mileageRate: string;
  terms: string;
}

function collect(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    if (!out[field]) out[field] = issue.message;
  }
  return out;
}

export function parsePayer(input: unknown): ParseResult<PayerValues> {
  const parsed = payerSchema.safeParse(input ?? {});
  const fieldErrors = parsed.success ? {} : collect(parsed.error);
  const raw = (input ?? {}) as Record<string, unknown>;
  const hourly = parseCents(raw.hourlyRate);
  if (hourly === null || hourly > MAX_HOURLY_CENTS) fieldErrors.hourlyRate = "Enter an hourly rate from $0.01 to $1,000.00, like 95.";
  const mileage = parseMileageRateTenths(typeof raw.mileageRate === "string" ? raw.mileageRate : "");
  if (mileage === null) fieldErrors.mileageRate = "Enter dollars per mile, like 0.725, up to $1.00.";
  if (parsed.success && !fieldErrors.name) {
    const problem = payerNameProblem(parsed.data.name);
    if (problem) fieldErrors.name = problem;
  }
  if (!parsed.success || hourly === null || mileage === null || Object.keys(fieldErrors).length > 0) return { ok: false, error: FIX, fieldErrors };
  const v = parsed.data;
  return { ok: true, data: { name: v.name, address: v.address, reference: v.reference, hourlyCents: hourly, minimumMinutes: v.minimumMinutes, roundingMinutes: v.roundingMinutes, mileageRateTenths: mileage, terms: v.terms as PaymentTerms } };
}

export interface SettingsValues {
  businessName: string;
  address: string;
  contact: string;
  paymentInstructions: string;
  /** The first invoice number, as typed. Absent or blank leaves the counter alone. Accepted only before any invoice has a number. */
  startingNumber?: string;
}

export type SettingsData = Omit<SettingsValues, "startingNumber"> & { startingNumber: number | null };

const startingNumber = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || (/^\d{1,6}$/.test(v) && Number(v) >= 1), "Enter a whole number from 1 to 999999.")
  .transform((v) => (v ? Number(v) : null));

const settingsSchema = z.object({
  startingNumber,
  businessName: text(NAME_MAX, "The business name"),
  address: text(ADDRESS_MAX, "The address", ADDRESS_LINES),
  contact: text(CONTACT_MAX, "The contact line"),
  paymentInstructions: text(INSTRUCTIONS_MAX, "The payment instructions", ADDRESS_LINES),
});

/** Blanks are allowed here: "Mark sent" is what asks for the business name and address. */
export function parseSettings(input: unknown): ParseResult<SettingsData> {
  const parsed = settingsSchema.safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: FIX, fieldErrors: collect(parsed.error) };
  return { ok: true, data: parsed.data };
}

const draftSchema = z.object({
  payerId: z.string().uuid("Choose a payer."),
  jobIds: z.array(z.string().uuid("Choose jobs from the list.")).min(1, "Choose at least one job.").max(MAX_LINES, `An invoice can have ${MAX_LINES} jobs at most.`)
    .refine((ids) => new Set(ids).size === ids.length, "A job can be on an invoice only once."),
});

export function parseDraft(input: unknown): ParseResult<{ payerId: string; jobIds: string[] }> {
  const parsed = draftSchema.safeParse(input ?? {});
  if (!parsed.success) return { ok: false, error: FIX, fieldErrors: collect(parsed.error) };
  return { ok: true, data: parsed.data };
}

/** The date an invoice was paid: a real day, not in the future and not before the invoice date. `today` is yyyy-MM-dd in the interpreter's zone. */
export function parsePaidOn(raw: unknown, invoiceDate: string, today: string): { ok: true; paidOn: string } | { ok: false; error: string } {
  const day = typeof raw === "string" ? raw.trim() : "";
  if (!isRealDay(day)) return { ok: false, error: "Enter the date as a date." };
  if (day > today) return { ok: false, error: "The paid date cannot be in the future." };
  if (day < invoiceDate) return { ok: false, error: "The paid date cannot be before the invoice date." };
  return { ok: true, paidOn: day };
}
