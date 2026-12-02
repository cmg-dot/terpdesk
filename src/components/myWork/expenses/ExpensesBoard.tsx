"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Download, FileSpreadsheet, Plus, Receipt } from "lucide-react";
import { deleteExpense } from "@/app/actions/expenses";
import { ExpenseForm } from "@/components/myWork/expenses/ExpenseForm";
import { ExpenseList } from "@/components/myWork/expenses/ExpenseList";
import { ExpenseToolbar } from "@/components/myWork/expenses/ExpenseToolbar";
import { TaxSummaryCard } from "@/components/myWork/expenses/TaxSummaryCard";
import { MyWorkPager } from "@/components/myWork/MyWorkPager";
import { Reveal } from "@/components/myWork/Reveal";
import { useProLocked } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { Dropdown } from "@/components/ui/Dropdown";
import { useHoursMotion } from "@/hooks/useHoursMotion";
import { DEFAULT_EXPENSE_FILTERS, applyExpenseFilters, expenseExportHref } from "@/lib/expenseFilters";
import type { ExpenseFilters } from "@/lib/expenseFilters";
import { emptyExpenseForm, summarizeYear, taxYears, yearOf } from "@/lib/expenses";
import type { ExpenseFormValues, ExpenseView, RelatedJob, TaxMiles } from "@/lib/expenses";
import { pageWindow } from "@/lib/personalJobFilters";

interface Props {
  expenses: ExpenseView[];
  jobs: RelatedJob[];
  miles: TaxMiles;
  /** Today (yyyy-MM-dd) in the interpreter's profile time zone. */
  today: string;
  onExpenses: (update: (list: ExpenseView[]) => ExpenseView[]) => void;
}

const PER_PAGE = 10;
const BOX = "rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)] sm:p-8";
const TOP = "inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-[14px] font-medium transition-colors motion-reduce:transition-none";
const OUTLINE = `${TOP} border border-[var(--banner-edge)] bg-white text-[var(--ink)] hover:bg-[var(--surface)]`;

/** The tax year, its summary, the expense cards (search, filters, ten a page) and the two CSV downloads. */
export function ExpensesBoard({ expenses, jobs, miles, today, onExpenses }: Props) {
  const [year, setYear] = useState(() => yearOf(today));
  const [filters, setFilters] = useState<ExpenseFilters>(DEFAULT_EXPENSE_FILTERS);
  const [adding, setAdding] = useState<ExpenseFormValues | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const listTop = useRef<HTMLDivElement>(null);
  const { reduce } = useHoursMotion();
  const locked = useProLocked();

  const years = useMemo(() => taxYears(expenses, miles, yearOf(today)), [expenses, miles, today]);
  const summary = useMemo(() => summarizeYear(expenses, miles, year), [expenses, miles, year]);
  const matching = useMemo(() => applyExpenseFilters(expenses, year, filters), [expenses, year, filters]);
  const update = (patch: Partial<ExpenseFilters>) => setFilters((current) => ({ ...current, ...patch }));
  // A new year, search, category or sort starts at page 1 again.
  const view = `${year}|${JSON.stringify(filters)}`;
  const [pager, setPager] = useState<{ view: string; page: number }>({ view, page: 1 });
  if (pager.view !== view) setPager({ view, page: 1 });
  const slot = pageWindow(matching.length, pager.view === view ? pager.page : 1, PER_PAGE);
  const goToPage = (page: number) => {
    setPager({ view, page });
    const top = listTop.current;
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  };

  const saved = (expense: ExpenseView) => {
    const edited = editingId === expense.id;
    onExpenses((list) => [expense, ...list.filter((e) => e.id !== expense.id)]);
    const into = yearOf(expense.spentOn);
    // An expense dated in another year moves the view there, so what was just saved is on screen.
    if (into !== year) setYear(into);
    setNotice(into !== year ? `Saved in ${into}.` : edited ? "Changes saved." : "Expense added.");
    if (edited) setEditingId(null);
    else setAdding(null);
  };
  const remove = async (expense: ExpenseView): Promise<string | null> => {
    try {
      const result = await deleteExpense(expense.id);
      if (!result.success) return result.error;
      onExpenses((list) => list.filter((e) => e.id !== expense.id));
      setNotice("Expense deleted.");
      return null;
    } catch {
      return "Something went wrong. Please try again.";
    }
  };

  return (
    <div className="space-y-5">
      <ProNotice what="expenses" />
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="ex-year" className="text-[13px] font-medium text-[var(--ink)]">Tax year</label>
          <Dropdown id="ex-year" variant="pill" value={String(year)} options={years.map((y) => ({ value: String(y), label: String(y) }))} onChange={(next) => { setNotice(null); setEditingId(null); setYear(Number(next)); }} />
        </div>
        {!locked && (
          <button type="button" onClick={() => { setNotice(null); setAdding(emptyExpenseForm(today, year, filters.category || undefined)); }} className={`${TOP} bg-[var(--forest)] text-white hover:opacity-90`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add expense
          </button>
        )}
        {matching.length > 0 && (
          <a href={expenseExportHref(year, "lines", filters)} download aria-label={`Export CSV, ${matching.length} ${matching.length === 1 ? "expense" : "expenses"} shown`} data-export="lines" className={OUTLINE}>
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
            <span className="rounded-full bg-[var(--tint)] px-2 py-0.5 text-[12px] font-semibold text-[var(--tint-ink)]">{matching.length}</span>
          </a>
        )}
        <a href={expenseExportHref(year, "summary")} download aria-label={`Summary CSV for ${year}`} data-export="summary" className={OUTLINE}>
          <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
          Summary CSV
        </a>
        {notice && <p role="status" className="text-[13px] font-medium text-[var(--tint-ink)]">{notice}</p>}
      </div>

      <AnimatePresence initial={false}>
        {adding && (
          <Reveal key="add">
            <ExpenseForm initial={adding} jobs={jobs} onSaved={saved} onCancel={() => setAdding(null)} />
          </Reveal>
        )}
      </AnimatePresence>

      <TaxSummaryCard summary={summary} miles={miles} selected={filters.category} onCategory={(category) => update({ category })} />

      {summary.count === 0 ? (
        <div data-expense-empty="year" className={BOX}>
          <Receipt className="mb-2 h-6 w-6 text-[var(--forest)]" aria-hidden="true" />
          <h2 className="text-[16px] font-semibold text-[var(--ink)]">No expenses logged for {year} yet</h2>
          <p className="mt-1 leading-relaxed">Add parking, tolls, training, equipment, dues or insurance as you pay them. The totals appear above and you can export them.</p>
        </div>
      ) : (
        <>
          <ExpenseToolbar filters={filters} shown={matching.length} total={summary.count} onChange={update} onClear={() => setFilters(DEFAULT_EXPENSE_FILTERS)} />
          {matching.length === 0 ? (
            <div data-expense-empty="match" className={`${BOX} text-center`}>
              <p className="font-medium text-[var(--ink)]">No expenses match</p>
              <p className="mt-1">Try a different search or category, or clear the filters.</p>
              <button type="button" onClick={() => setFilters(DEFAULT_EXPENSE_FILTERS)} className="mt-4 rounded-full border border-[var(--forest)] px-5 py-1.5 text-[13px] font-medium text-[var(--forest)] hover:bg-[var(--forest)] hover:text-[var(--canvas)]">
                Clear filters
              </button>
            </div>
          ) : (
            <ExpenseList ref={listTop} expenses={matching.slice(slot.start, slot.end)} jobs={jobs} page={slot.page} editingId={editingId} onEdit={(e) => { setNotice(null); setEditingId(e.id); }} onSaved={saved} onCancelEdit={() => setEditingId(null)} onDelete={remove} />
          )}
          <MyWorkPager window={slot} total={matching.length} onPage={goToPage} />
        </>
      )}
    </div>
  );
}
