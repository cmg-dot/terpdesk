"use client";

import { useRef } from "react";
import { Search, X } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { useSlashToFocus } from "@/hooks/useSlashToFocus";
import { EXPENSE_SORTS, EXPENSE_SORT_LABELS, MAX_EXPENSE_QUERY, hasActiveExpenseFilters } from "@/lib/expenseFilters";
import type { ExpenseFilters, ExpenseSort } from "@/lib/expenseFilters";
import { CATEGORY_LABELS, EXPENSE_CATEGORIES } from "@/lib/validation/expense";
import type { ExpenseCategory } from "@/lib/validation/expense";

interface Props {
  filters: ExpenseFilters;
  shown: number;
  total: number;
  onChange: (patch: Partial<ExpenseFilters>) => void;
  onClear: () => void;
}

const CATEGORY_CHOICES = [{ value: "", label: "All categories" }, ...EXPENSE_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))];
const SORT_CHOICES = EXPENSE_SORTS.map((key) => ({ value: key, label: EXPENSE_SORT_LABELS[key] }));

/** Search (press "/" to jump to it, Escape to clear), the category and sort choices, and "Showing X of Y". */
export function ExpenseToolbar({ filters, shown, total, onChange, onClear }: Props) {
  const search = useRef<HTMLInputElement>(null);
  useSlashToFocus(search);

  return (
    <div className="space-y-3" data-expense-toolbar="">
      <div className="flex flex-col gap-2 lg:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--sage)]" aria-hidden="true" />
          <input
            ref={search}
            type="search"
            value={filters.query}
            onChange={(event) => onChange({ query: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                if (filters.query) onChange({ query: "" });
                else event.currentTarget.blur();
              }
            }}
            maxLength={MAX_EXPENSE_QUERY}
            placeholder="Search expenses"
            aria-label="Search expenses"
            className="h-11 w-full rounded-full border border-[var(--banner-edge)] bg-white pl-11 pr-12 text-[14px] text-[var(--ink)] placeholder:text-[var(--placeholder)] focus:border-[var(--forest)] focus:outline-none focus:ring-2 focus:ring-[var(--forest)]/20 [&::-webkit-search-cancel-button]:hidden"
          />
          {filters.query ? (
            <button type="button" onClick={() => { onChange({ query: "" }); search.current?.focus(); }} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[var(--sage)] hover:bg-[var(--tint)]">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <kbd aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 hidden h-6 min-w-6 -translate-y-1/2 items-center justify-center rounded-md border border-[var(--banner-edge)] bg-[var(--canvas)] px-1.5 text-[12px] font-medium text-[var(--sage)] md:flex">
              /
            </kbd>
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:w-[26rem]">
          <Dropdown id="ex-filter-category" ariaLabel="Category filter" variant="form" className="w-full" value={filters.category} options={CATEGORY_CHOICES} onChange={(category) => onChange({ category: category as ExpenseCategory | "" })} />
          <Dropdown id="ex-filter-sort" ariaLabel="Sort expenses" variant="form" className="w-full" value={filters.sort} options={SORT_CHOICES} onChange={(sort) => onChange({ sort: sort as ExpenseSort })} />
        </div>
      </div>

      <p className="flex items-center gap-3 pl-1 text-[13px] text-[var(--sage)]" aria-live="polite" data-expense-count="">
        Showing {shown} of {total}
        {hasActiveExpenseFilters(filters) && (
          <button type="button" onClick={onClear} className="font-medium text-[var(--forest)] underline-offset-4 hover:underline">
            Clear filters
          </button>
        )}
      </p>
    </div>
  );
}
