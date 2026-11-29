import type { ExpenseView } from "@/lib/expenses";
import { yearOf } from "@/lib/expenses";
import { CATEGORY_LABELS, isCategory } from "@/lib/validation/expense";
import type { ExpenseCategory } from "@/lib/validation/expense";

/**
 * What one tax year's expense list can be narrowed and ordered by, and what the export route reads from its address. Pure: the browser
 * narrows its own copy, and the line-item CSV applies the same rules on the server.
 */

export type ExpenseSort = "newest" | "oldest" | "largest";
export interface ExpenseFilters {
  query: string;
  /** "" = every category. */
  category: ExpenseCategory | "";
  sort: ExpenseSort;
}

export const EXPENSE_SORTS: readonly ExpenseSort[] = ["newest", "oldest", "largest"];
export const EXPENSE_SORT_LABELS: Record<ExpenseSort, string> = { newest: "Newest first", oldest: "Oldest first", largest: "Largest first" };
export const DEFAULT_EXPENSE_FILTERS: ExpenseFilters = { query: "", category: "", sort: "newest" };
export const MAX_EXPENSE_QUERY = 100;

const byDate = (a: ExpenseView, b: ExpenseView): number => b.spentOn.localeCompare(a.spentOn) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
const SORTERS: Record<ExpenseSort, (a: ExpenseView, b: ExpenseView) => number> = {
  newest: byDate,
  oldest: (a, b) => -byDate(a, b),
  largest: (a, b) => b.amountCents - a.amountCents || byDate(a, b),
};

/** True when every word typed appears in the description or the category's name, ignoring case. */
export function matchesExpenseQuery(e: ExpenseView, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = `${e.description} ${CATEGORY_LABELS[e.category]}`.toLowerCase();
  return words.every((word) => haystack.includes(word));
}

export function applyExpenseFilters(expenses: readonly ExpenseView[], year: number, filters: ExpenseFilters): ExpenseView[] {
  return expenses
    .filter((e) => yearOf(e.spentOn) === year)
    .filter((e) => filters.category === "" || e.category === filters.category)
    .filter((e) => matchesExpenseQuery(e, filters.query))
    .sort(SORTERS[filters.sort]);
}

export const hasActiveExpenseFilters = (f: ExpenseFilters): boolean => f.query.trim() !== "" || f.category !== "" || f.sort !== DEFAULT_EXPENSE_FILTERS.sort;

export type ExpenseReport = "lines" | "summary";
const ROUTE = "/api/my-work/expenses/export";

/** The line items as they are shown (year, category, search), or the year's summary. */
export function expenseExportHref(year: number, report: ExpenseReport, filters: ExpenseFilters = DEFAULT_EXPENSE_FILTERS): string {
  const search = new URLSearchParams({ year: String(year) });
  if (report === "summary") search.set("report", "summary");
  else {
    if (filters.category) search.set("category", filters.category);
    if (filters.query.trim()) search.set("q", filters.query.trim().slice(0, MAX_EXPENSE_QUERY));
  }
  return `${ROUTE}?${search.toString()}`;
}

export type ExpenseExportQuery = { ok: true; year: number; report: ExpenseReport; filters: ExpenseFilters } | { ok: false; error: string };

/** Strict on purpose: a tax export never falls back to "something else" when the year, report or category is not understood. */
export function parseExpenseExportQuery(params: URLSearchParams): ExpenseExportQuery {
  const yearText = params.get("year") ?? "";
  const year = Number(yearText);
  if (!/^\d{4}$/.test(yearText) || year < 2000 || year > 2100) return { ok: false, error: "Choose a tax year, like 2026." };
  const report = params.get("report") ?? "lines";
  if (report !== "lines" && report !== "summary") return { ok: false, error: "Unknown report." };
  const category = params.get("category") ?? "";
  if (category !== "" && !isCategory(category)) return { ok: false, error: "Unknown category." };
  return { ok: true, year, report, filters: { query: (params.get("q") ?? "").slice(0, MAX_EXPENSE_QUERY), category, sort: "oldest" } };
}
