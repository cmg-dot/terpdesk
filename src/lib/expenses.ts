import type { SelectExpense } from "@/db/expenseSchema";
import { centsToInput } from "@/lib/billing/money";
import { dayNumberOf } from "@/lib/validation/ceu";
import { EXPENSE_CATEGORIES, RELATED_JOB_DAYS } from "@/lib/validation/expense";
import type { ExpenseCategory } from "@/lib/validation/expense";

/**
 * The Expenses tab's records as the browser sees them, the tax-year arithmetic and the related-job window. Pure. Money is summed in whole
 * cents and miles in tenths, so nothing drifts. No mileage rate and no judgement about what is deductible lives here or anywhere.
 */

export interface ExpenseView {
  id: string;
  spentOn: string;
  category: ExpenseCategory;
  amountCents: number;
  description: string;
  /** "", "job:<id>" or "request:<id>". */
  link: string;
  /** ISO text. */
  createdAt: string;
}

export const linkOf = (row: { personalJobId: string | null; requestId: string | null }): string =>
  row.personalJobId ? `job:${row.personalJobId}` : row.requestId ? `request:${row.requestId}` : "";

export const toExpenseView = (row: SelectExpense): ExpenseView => ({
  id: row.id,
  spentOn: row.spentOn,
  category: row.category,
  amountCents: row.amountCents,
  description: row.description,
  link: linkOf(row),
  createdAt: row.createdAt.toISOString(),
});

/* ---------- related jobs ---------- */

export interface RelatedJob {
  /** The form's value: "job:<id>" or "request:<id>". */
  key: string;
  kind: "personal" | "agency";
  /** The job's local start date (yyyy-MM-dd). */
  date: string;
  /** Shown on screen only (the interpreter's own label, or the job title they already see). Never written to a CSV. */
  title: string;
}

export const KIND_LABELS: Record<RelatedJob["kind"], string> = { personal: "Personal job", agency: "Agency job" };

export const withinWindow = (jobDate: string, spentOn: string): boolean => Math.abs(dayNumberOf(jobDate) - dayNumberOf(spentOn)) <= RELATED_JOB_DAYS;

/** The jobs the picker offers for a date: those within the window, nearest first, plus the one already chosen even if it is further away. */
export function relatedJobChoices(jobs: readonly RelatedJob[], spentOn: string, keep: string = ""): RelatedJob[] {
  const dated = /^\d{4}-\d{2}-\d{2}$/.test(spentOn);
  const distance = (job: RelatedJob) => (dated ? Math.abs(dayNumberOf(job.date) - dayNumberOf(spentOn)) : 0);
  return jobs
    .filter((job) => job.key === keep || (dated && withinWindow(job.date, spentOn)))
    .sort((a, b) => distance(a) - distance(b) || b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
}

/* ---------- miles ---------- */

export interface MileItem {
  /** The job's local start date. */
  date: string;
  miles: number;
}
export type MilesProblem = "not_ready" | "error";
export interface TaxMiles {
  /** Approved agency miles and miles not yet approved, or why they could not be read. */
  agency: { status: "ok"; approved: MileItem[]; pending: MileItem[] } | { status: MilesProblem };
  /** Counted miles of completed personal jobs, or why they could not be read. */
  personal: { status: "ok"; items: MileItem[] } | { status: MilesProblem };
}

/* ---------- the tax year ---------- */

export const yearOf = (day: string): number => Number(day.slice(0, 4));

const inYear = <T extends { date: string }>(items: readonly T[], year: number): T[] => items.filter((i) => yearOf(i.date) === year);
export const sumMiles = (items: readonly MileItem[]): number => items.reduce((tenths, i) => tenths + Math.round(i.miles * 10), 0) / 10;

export interface CategoryTotal {
  category: ExpenseCategory;
  count: number;
  cents: number;
}
export interface YearSummary {
  year: number;
  categories: CategoryTotal[];
  count: number;
  cents: number;
  /** Null = that source could not be read (never shown as 0). */
  agencyMiles: number | null;
  personalMiles: number | null;
  /** Null unless both sources were read. */
  combinedMiles: number | null;
  /** Agency miles reported but not approved; not part of any total. */
  pendingMiles: number;
}

export function summarizeYear(expenses: readonly ExpenseView[], miles: TaxMiles, year: number): YearSummary {
  const own = expenses.filter((e) => yearOf(e.spentOn) === year);
  const categories = EXPENSE_CATEGORIES.map((category) => {
    const rows = own.filter((e) => e.category === category);
    return { category, count: rows.length, cents: rows.reduce((sum, e) => sum + e.amountCents, 0) };
  });
  const agencyMiles = miles.agency.status === "ok" ? sumMiles(inYear(miles.agency.approved, year)) : null;
  const personalMiles = miles.personal.status === "ok" ? sumMiles(inYear(miles.personal.items, year)) : null;
  return {
    year,
    categories,
    count: own.length,
    cents: own.reduce((sum, e) => sum + e.amountCents, 0),
    agencyMiles,
    personalMiles,
    combinedMiles: agencyMiles === null || personalMiles === null ? null : (Math.round(agencyMiles * 10) + Math.round(personalMiles * 10)) / 10,
    pendingMiles: miles.agency.status === "ok" ? sumMiles(inYear(miles.agency.pending, year)) : 0,
  };
}

/** Years with an expense or any miles, plus the current one, newest first. */
export function taxYears(expenses: readonly ExpenseView[], miles: TaxMiles, currentYear: number): number[] {
  const days = [
    ...expenses.map((e) => e.spentOn),
    ...(miles.agency.status === "ok" ? [...miles.agency.approved, ...miles.agency.pending].map((i) => i.date) : []),
    ...(miles.personal.status === "ok" ? miles.personal.items.map((i) => i.date) : []),
  ];
  return Array.from(new Set([currentYear, ...days.map(yearOf).filter((y) => Number.isInteger(y) && y >= 2000)])).sort((a, b) => b - a);
}

/* ---------- form values ---------- */

export interface ExpenseFormValues {
  spentOn: string;
  category: ExpenseCategory;
  amount: string;
  description: string;
  link: string;
}

/** A new expense: today when the year shown is this year, else the last day of that year. */
export const emptyExpenseForm = (today: string, year: number, category: ExpenseCategory = "parking_tolls"): ExpenseFormValues => ({
  spentOn: yearOf(today) === year ? today : `${year}-12-31`, category, amount: "", description: "", link: "",
});

export const expenseFormValues = (e: ExpenseView): ExpenseFormValues => ({
  spentOn: e.spentOn, category: e.category, amount: centsToInput(e.amountCents), description: e.description, link: e.link,
});
