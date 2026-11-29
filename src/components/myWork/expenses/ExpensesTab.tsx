"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Lock } from "lucide-react";
import { loadMyExpenses } from "@/app/actions/expenses";
import { ExpensesBoard } from "@/components/myWork/expenses/ExpensesBoard";
import type { ExpenseView } from "@/lib/expenses";
import type { ExpensesData } from "@/lib/expensesData";

const BOX = "rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)] sm:p-8";
const MESSAGES: Record<"not_ready" | "not_linked" | "error", string> = {
  not_ready: "Expenses are not set up on this database yet. Please check back soon.",
  not_linked: "Connect your interpreter profile (use the link we emailed you) before logging expenses.",
  error: "We could not load your expenses. Please try again.",
};

/**
 * The Expenses tab. It loads when it is first opened and again each time it is reopened (so a personal job just added, or miles just
 * approved, show up), keeping what is on screen meanwhile. `initialData` lets a test draw it without the server.
 */
export function ExpensesTab({ active, initialData = null }: { active: boolean; initialData?: ExpensesData | null }) {
  const [data, setData] = useState<ExpensesData | null>(initialData);
  // Counts the changes made here, so a reload that started before a save never replaces the list with the older one.
  const edits = useRef(0);

  const reload = useCallback(() => {
    const before = edits.current;
    const apply = (next: ExpensesData) => {
      if (edits.current !== before) return;
      setData((current) => (next.status !== "ok" && current?.status === "ok" ? current : next));
    };
    loadMyExpenses().then(apply, () => apply({ status: "error" }));
  }, []);

  useEffect(() => {
    if (active) reload();
  }, [active, reload]);

  const onExpenses = (update: (list: ExpenseView[]) => ExpenseView[]) => {
    edits.current += 1;
    setData((current) => (current?.status === "ok" ? { ...current, expenses: update(current.expenses) } : current));
  };

  return (
    <div className="space-y-5" data-expenses="">
      <p className="flex items-start gap-2.5 rounded-2xl border border-l-4 border-[var(--banner-edge)] border-l-[var(--accent)] bg-[var(--surface)] px-4 py-3 text-[13px] leading-relaxed text-[var(--forest)]">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          <span className="font-semibold">Private to you. Agencies never see this.</span> Keep a record of what your work costs you, for your own tax-year totals. No client
          names or PHI.
        </span>
      </p>
      {data === null && <p role="status" className={BOX}>Loading your expenses...</p>}
      {data !== null && data.status !== "ok" && (
        <div role="alert" className={BOX}>
          <p>{MESSAGES[data.status]}</p>
          {data.status === "error" && (
            <button type="button" onClick={() => { setData(null); reload(); }} className="mt-4 min-h-11 rounded-full border border-[var(--banner-edge)] bg-white px-5 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)]">
              Try again
            </button>
          )}
        </div>
      )}
      {data?.status === "ok" && <ExpensesBoard expenses={data.expenses} jobs={data.jobs} miles={data.miles} today={data.today} onExpenses={onExpenses} />}
    </div>
  );
}
