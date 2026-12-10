import { requireInterpreter } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import type { ExpenseView } from "@/lib/expenses";
import { readExpenseSources } from "@/lib/expenseSources";
import { readExpenses } from "@/lib/expensesStore";
import { interpreterToday } from "@/lib/invoicing/guard";
import { listInvoices } from "@/lib/invoicing/store";
import type { InvoiceSummary } from "@/lib/invoicing/types";
import { logError } from "@/lib/logError";
import { summarizeQuarters, summaryYears } from "@/lib/summary/quarters";
import type { SourceStatus, YearSummaryByQuarter } from "@/lib/summary/quarters";

/**
 * What the quarterly summary needs, for the signed-in interpreter only (plain server code, called by the page; not a Server Action). Invoices,
 * expenses and miles are read side by side and each fails on its own: a database without the invoice tables (0022) or the expenses table
 * (0018) says so for that source while the others still show. Nothing the interpreter typed is ever logged.
 */

export type SummarySources = { invoices: SourceStatus; expenses: SourceStatus; agencyMiles: SourceStatus; personalMiles: SourceStatus };
export type SummaryData =
  | { status: "not_linked" }
  | {
      status: "ok";
      year: number;
      years: number[];
      today: string;
      summary: YearSummaryByQuarter;
      sources: SummarySources;
      /** Invoices sent and not yet marked paid, whatever their year (income counts an invoice only once paid); null when invoices could not be read. */
      unpaidSent: number | null;
    };

/** A source's rows, or null with why it could not be read. */
async function attempt<T>(where: string, read: () => Promise<T>): Promise<{ status: SourceStatus; value: T | null }> {
  try {
    return { status: "ok", value: await read() };
  } catch (err) {
    if (isMissingTable(err)) return { status: "not_ready", value: null };
    logError(where, err);
    return { status: "error", value: null };
  }
}

export async function loadQuarterlySummary(requestedYear?: string): Promise<SummaryData> {
  let interpreterId: string;
  try {
    ({ interpreterId } = await requireInterpreter());
  } catch {
    return { status: "not_linked" };
  }
  const [invoices, expenses, sources, today] = await Promise.all([
    attempt<InvoiceSummary[]>("summary.invoices", () => listInvoices(interpreterId)),
    attempt<ExpenseView[]>("summary.expenses", () => readExpenses(interpreterId)),
    readExpenseSources(interpreterId),
    interpreterToday(interpreterId).catch(() => new Date().toISOString().slice(0, 10)),
  ]);
  const currentYear = Number(today.slice(0, 4));
  const years = summaryYears(invoices.value, expenses.value, sources.miles, currentYear);
  const asked = Number(requestedYear);
  const year = Number.isInteger(asked) && years.includes(asked) ? asked : currentYear;
  return {
    status: "ok",
    year,
    years,
    today,
    summary: summarizeQuarters({ year, today, invoices: invoices.value, expenses: expenses.value, miles: sources.miles }),
    sources: { invoices: invoices.status, expenses: expenses.status, agencyMiles: sources.miles.agency.status, personalMiles: sources.miles.personal.status },
    unpaidSent: invoices.value?.filter((i) => i.status === "sent").length ?? null,
  };
}
