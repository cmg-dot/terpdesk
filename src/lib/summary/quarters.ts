import { sumMiles, taxYears, yearOf } from "@/lib/expenses";
import type { ExpenseView, MileItem, TaxMiles } from "@/lib/expenses";
import type { InvoiceSummary } from "@/lib/invoicing/types";

/**
 * The quarterly summary's arithmetic. Pure. Every record already carries a calendar day (an invoice's paid date, an expense's date, a job's
 * local start date), so a quarter is read from the month and no time zone is involved. Money is summed in whole cents and miles in tenths with
 * the Expenses card's own sumMiles, so this screen and that card always agree. A source that could not be read is null, never 0.
 */

export type Quarter = 1 | 2 | 3 | 4;
export type SourceStatus = "ok" | "not_ready" | "error";

export const QUARTERS: readonly Quarter[] = [1, 2, 3, 4];
export const QUARTER_LABELS: Record<Quarter, string> = { 1: "Jan–Mar", 2: "Apr–Jun", 3: "Jul–Sep", 4: "Oct–Dec" };

export interface PeriodFigures {
  incomeCents: number | null;
  paidCount: number;
  expenseCents: number | null;
  expenseCount: number;
  agencyMiles: number | null;
  personalMiles: number | null;
  /** Null unless both mile sources were read. */
  combinedMiles: number | null;
}
export interface QuarterSummary extends PeriodFigures {
  quarter: Quarter;
  label: string;
  range: string;
  state: "past" | "current" | "future";
  /** Nothing recorded: no paid invoice, no expense, no miles. */
  empty: boolean;
}
export interface YearSummaryByQuarter {
  year: number;
  quarters: QuarterSummary[];
  total: PeriodFigures;
}

export const quarterOf = (day: string): Quarter => (Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1) as Quarter;

const inPeriod = (day: string, year: number, quarter: Quarter | null): boolean => yearOf(day) === year && (quarter === null || quarterOf(day) === quarter);

function figures(input: SummaryInput, quarter: Quarter | null): PeriodFigures {
  const { year, invoices, expenses, miles } = input;
  const paid = invoices?.filter((i) => i.status === "paid" && i.paidOn && inPeriod(i.paidOn, year, quarter)) ?? [];
  const spent = expenses?.filter((e) => inPeriod(e.spentOn, year, quarter)) ?? [];
  const pick = (items: readonly MileItem[]) => sumMiles(items.filter((m) => inPeriod(m.date, year, quarter)));
  const agencyMiles = miles.agency.status === "ok" ? pick(miles.agency.approved) : null;
  const personalMiles = miles.personal.status === "ok" ? pick(miles.personal.items) : null;
  return {
    incomeCents: invoices ? paid.reduce((sum, i) => sum + i.totalCents, 0) : null,
    paidCount: paid.length,
    expenseCents: expenses ? spent.reduce((sum, e) => sum + e.amountCents, 0) : null,
    expenseCount: spent.length,
    agencyMiles,
    personalMiles,
    combinedMiles: agencyMiles === null || personalMiles === null ? null : (Math.round(agencyMiles * 10) + Math.round(personalMiles * 10)) / 10,
  };
}

export interface SummaryInput {
  year: number;
  /** yyyy-MM-dd in the interpreter's own time zone. */
  today: string;
  /** null: the source could not be read. */
  invoices: InvoiceSummary[] | null;
  expenses: ExpenseView[] | null;
  miles: TaxMiles;
}

export function summarizeQuarters(input: SummaryInput): YearSummaryByQuarter {
  const nowYear = yearOf(input.today);
  const nowQuarter = quarterOf(input.today);
  const quarters = QUARTERS.map((quarter): QuarterSummary => {
    const f = figures(input, quarter);
    const state = input.year < nowYear || (input.year === nowYear && quarter < nowQuarter) ? "past" : input.year === nowYear && quarter === nowQuarter ? "current" : "future";
    const empty = f.paidCount === 0 && f.expenseCount === 0 && !f.agencyMiles && !f.personalMiles;
    return { ...f, quarter, label: `Q${quarter}`, range: QUARTER_LABELS[quarter], state, empty };
  });
  return { year: input.year, quarters, total: figures(input, null) };
}

/** The Expenses card's years plus the years an invoice was paid in, newest first (the current year is always there). */
export function summaryYears(invoices: readonly InvoiceSummary[] | null, expenses: readonly ExpenseView[] | null, miles: TaxMiles, currentYear: number): number[] {
  const paidYears = (invoices ?? []).flatMap((i) => (i.status === "paid" && i.paidOn ? [yearOf(i.paidOn)] : [])).filter((y) => Number.isInteger(y) && y >= 2000);
  return Array.from(new Set([...taxYears(expenses ?? [], miles, currentYear), ...paidYears])).sort((a, b) => b - a);
}
