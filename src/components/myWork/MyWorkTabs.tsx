"use client";

import Link from "next/link";
import { useState } from "react";
import type { ReactNode } from "react";
import { ExpensesTab } from "@/components/myWork/expenses/ExpensesTab";
import { writeAddress } from "@/hooks/useWebsiteRequestFilters";

export type MyWorkView = "jobs" | "expenses";

const TABS: { id: MyWorkView; label: string }[] = [
  { id: "jobs", label: "Jobs" },
  { id: "expenses", label: "Expenses" },
];

interface MyWorkTabsProps {
  /** "expenses" when the address says `?view=expenses`; otherwise Jobs opens. */
  initialView: MyWorkView;
  /** The Jobs panel, drawn by the page. */
  jobs: ReactNode;
}

/**
 * My work's two tabs. Both panels stay mounted (the other is only hidden), so a search, a filter or an open form survives a switch. The
 * address follows the tab, so a reload or a bookmark comes back to the same one.
 */
export function MyWorkTabs({ initialView, jobs }: MyWorkTabsProps) {
  const [view, setView] = useState<MyWorkView>(initialView);
  const choose = (next: MyWorkView) => {
    setView(next);
    // The address only: going through the router would re-run this page on the server and could wipe what was typed.
    writeAddress(next === "expenses" ? "/my-work?view=expenses" : "/my-work");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3">
      <div role="tablist" aria-label="My work sections" className="flex flex-wrap gap-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`my-work-view-${t.id}`}
            aria-selected={view === t.id}
            aria-controls={`my-work-panel-${t.id}`}
            onClick={() => choose(t.id)}
            className={`min-h-11 rounded-full border px-5 text-sm font-medium transition-colors motion-reduce:transition-none sm:min-h-10 ${
              view === t.id ? "border-[var(--forest)] bg-[var(--forest)] text-[var(--canvas)]" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
        {/* A link to another page, not a tab: it sits beside the tab list, styled to match. */}
        <Link href="/my-work/invoices" className="inline-flex min-h-11 items-center rounded-full border border-gray-200 bg-white px-5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 motion-reduce:transition-none sm:min-h-10">
          Invoices
        </Link>
        <Link href="/my-work/summary" className="inline-flex min-h-11 items-center rounded-full border border-gray-200 bg-white px-5 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 motion-reduce:transition-none sm:min-h-10">
          Summary
        </Link>
      </div>

      <div role="tabpanel" id="my-work-panel-jobs" aria-labelledby="my-work-view-jobs" hidden={view !== "jobs"}>
        {jobs}
      </div>
      <div role="tabpanel" id="my-work-panel-expenses" aria-labelledby="my-work-view-expenses" hidden={view !== "expenses"}>
        <ExpensesTab active={view === "expenses"} />
      </div>
    </div>
  );
}
