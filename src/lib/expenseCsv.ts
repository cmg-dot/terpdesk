import Papa from "papaparse";
import { KIND_LABELS } from "@/lib/expenses";
import type { ExpenseView, RelatedJob, YearSummary } from "@/lib/expenses";
import { CATEGORY_LABELS } from "@/lib/validation/expense";

/**
 * The two expense CSVs. Pure. Every cell goes through Papa's `escapeFormulae`, so text that starts with = + - @, a tab or a carriage
 * return is written with a leading quote and a spreadsheet shows it as text instead of running it. A related job is only ever "Agency
 * job" or "Personal job" and its date: a job's title or label can name a client, so it never reaches a file that gets passed to someone.
 */

export const EXPENSE_LINES_HEADER = ["Date", "Category", "Vendor or description", "Amount (USD)", "Related job", "Job date"] as const;
export const EXPENSE_SUMMARY_HEADER = ["Tax year", "Section", "Item", "Count", "Amount (USD)", "Miles"] as const;
export const SUMMARY_NOTE = "Not tax advice. No mileage rate is applied. Costs or miles an agency pays back to you may not be deductible.";

const dollars = (cents: number): string => (cents / 100).toFixed(2);
const csv = (fields: readonly string[], data: string[][]): string =>
  `﻿${Papa.unparse({ fields: [...fields], data }, { escapeFormulae: true, newline: "\r\n" })}`;

export function expenseLineRows(expenses: readonly ExpenseView[], jobs: readonly RelatedJob[]): string[][] {
  const byKey = new Map(jobs.map((job) => [job.key, job]));
  return expenses.map((e) => {
    const kind = e.link.startsWith("job:") ? "personal" : e.link.startsWith("request:") ? "agency" : null;
    return [e.spentOn, CATEGORY_LABELS[e.category], e.description, dollars(e.amountCents), kind ? KIND_LABELS[kind] : "", byKey.get(e.link)?.date ?? ""];
  });
}

export const expenseLinesCsv = (expenses: readonly ExpenseView[], jobs: readonly RelatedJob[]): string => csv(EXPENSE_LINES_HEADER, expenseLineRows(expenses, jobs));

const miles = (value: number | null): string => (value === null ? "Unavailable" : value.toFixed(1));

export function expenseSummaryRows(s: YearSummary): string[][] {
  const year = String(s.year);
  return [
    ...s.categories.map((c) => [year, "Expenses", CATEGORY_LABELS[c.category], String(c.count), dollars(c.cents), ""]),
    [year, "Expenses", "All categories", String(s.count), dollars(s.cents), ""],
    [year, "Mileage", "Agency-approved miles", "", "", miles(s.agencyMiles)],
    [year, "Mileage", "Completed personal job miles", "", "", miles(s.personalMiles)],
    [year, "Mileage", "Combined miles", "", "", miles(s.combinedMiles)],
    [year, "Note", SUMMARY_NOTE, "", "", ""],
  ];
}

export const expenseSummaryCsv = (summary: YearSummary): string => csv(EXPENSE_SUMMARY_HEADER, expenseSummaryRows(summary));
