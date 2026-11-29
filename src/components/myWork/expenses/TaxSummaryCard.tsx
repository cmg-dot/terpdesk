"use client";

import { formatCents } from "@/lib/billing/money";
import type { MilesProblem, TaxMiles, YearSummary } from "@/lib/expenses";
import { CATEGORY_LABELS } from "@/lib/validation/expense";
import type { ExpenseCategory } from "@/lib/validation/expense";

export const TAX_NOTICE =
  "Not tax advice. terpDESK applies no mileage rate and does not decide what you can deduct. Costs or miles an agency pays back to you may not be deductible.";
export const MILES_NOTE = "Approved agency miles and completed personal jobs only; upcoming jobs are not counted. A job logged in both places counts twice.";
const WHY: Record<MilesProblem, string> = { not_ready: "Not set up on this database yet.", error: "Could not be loaded. Open this tab again to retry." };

interface Props {
  summary: YearSummary;
  miles: TaxMiles;
  /** The category the list is narrowed to ("" = all). */
  selected: ExpenseCategory | "";
  onCategory: (category: ExpenseCategory | "") => void;
}

function MilesRow({ label, value, why, strong = false }: { label: string; value: number | null; why?: string; strong?: boolean }) {
  return (
    <div data-miles={label} className={`flex items-start justify-between gap-3 px-3 py-2 ${strong ? "rounded-xl bg-[var(--tint)] font-semibold text-[var(--tint-ink)]" : "text-[var(--ink)]"}`}>
      <dt className="text-[14px]">
        {label}
        {why && <span className="block text-[12px] font-normal text-[var(--sage)]">{why}</span>}
      </dt>
      <dd className="shrink-0 text-right text-[14px] tabular-nums">{value === null ? "Miles unavailable" : `${value.toFixed(1)} mi`}</dd>
    </div>
  );
}

/** One tax year at a glance: each category's count and total (press one to narrow the list), the miles beside them, and the notice. */
export function TaxSummaryCard({ summary, miles, selected, onCategory }: Props) {
  return (
    <section aria-labelledby="expense-summary-title" data-expense-summary="" className="space-y-4 rounded-2xl border border-[var(--banner-edge)] bg-white p-4 sm:p-5">
      <h2 id="expense-summary-title" className="text-lg font-semibold text-[var(--ink)]">
        {summary.year} summary
      </h2>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-1">
          <h3 className="px-3 text-[12px] font-semibold uppercase tracking-wide text-[var(--sage)]">Expenses</h3>
          <ul>
            {summary.categories.map((row) => {
              const on = selected === row.category;
              return (
                <li key={row.category}>
                  <button
                    type="button"
                    aria-pressed={on}
                    data-category={row.category}
                    onClick={() => onCategory(on ? "" : row.category)}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[14px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] motion-reduce:transition-none sm:min-h-10 ${
                      on ? "bg-[var(--pill)] text-white" : "text-[var(--ink)] hover:bg-[var(--surface)]"
                    }`}
                  >
                    <span className="min-w-0 flex-1">{CATEGORY_LABELS[row.category]}</span>
                    <span className={`tabular-nums ${on ? "text-white/80" : "text-[var(--sage)]"}`} data-count="">{row.count}</span>
                    <span className="w-24 shrink-0 text-right font-medium tabular-nums" data-total="">{formatCents(row.cents)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div data-expense-total="" className="flex items-center gap-3 rounded-xl bg-[var(--tint)] px-3 py-2 text-[14px] font-semibold text-[var(--tint-ink)]">
            <span className="min-w-0 flex-1">Total</span>
            <span className="tabular-nums">{summary.count}</span>
            <span className="w-24 shrink-0 text-right tabular-nums">{formatCents(summary.cents)}</span>
          </div>
        </div>

        <div className="space-y-1">
          <h3 className="px-3 text-[12px] font-semibold uppercase tracking-wide text-[var(--sage)]">Miles</h3>
          <dl className="space-y-1">
            <MilesRow label="Agency-approved" value={summary.agencyMiles} why={miles.agency.status === "ok" ? undefined : WHY[miles.agency.status]} />
            <MilesRow label="Personal jobs" value={summary.personalMiles} why={miles.personal.status === "ok" ? undefined : WHY[miles.personal.status]} />
            <MilesRow label="Combined" value={summary.combinedMiles} strong />
          </dl>
          <p className="px-3 pt-1 text-[12px] leading-relaxed text-[var(--sage)]" data-miles-note="">{MILES_NOTE}</p>
          {summary.pendingMiles > 0 && (
            <p className="px-3 text-[12px] leading-relaxed text-[var(--sage)]" data-miles-pending="">
              {summary.pendingMiles.toFixed(1)} mi reported to agencies and not yet approved, not counted.
            </p>
          )}
        </div>
      </div>
      <p className="border-t border-[var(--banner-edge)] pt-3 text-[12px] leading-relaxed text-[var(--sage)]" data-tax-notice="">{TAX_NOTICE}</p>
    </section>
  );
}
