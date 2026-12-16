import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FILTERS, TABS } from "@/lib/platform/accounts";
import type { AccountFilter, PlatformTab } from "@/lib/platform/accounts";
import { accountsHref } from "@/lib/platform/accountQuery";
import type { AccountPage, AccountQuery } from "@/lib/platform/accountQuery";

const PAGE_BUTTON = "inline-flex min-h-9 items-center gap-1 rounded-full border px-3.5 text-[13px] font-medium";

/** Previous and Next, as links that keep every control. At either end the button stays in place, greyed out, so nothing jumps. */
export function AccountPager({ query, result }: { query: AccountQuery; result: AccountPage }) {
  const step = (to: number, label: string, icon: "prev" | "next") => {
    const inner = (
      <>
        {icon === "prev" && <ChevronLeft aria-hidden="true" className="h-4 w-4" />}
        {label}
        {icon === "next" && <ChevronRight aria-hidden="true" className="h-4 w-4" />}
      </>
    );
    const off = to < 1 || to > result.pageCount;
    return off ? (
      <span aria-disabled="true" className={`${PAGE_BUTTON} cursor-not-allowed border-gray-200 bg-gray-50 text-gray-600`}>{inner}</span>
    ) : (
      <Link href={accountsHref(query, { page: to })} className={`${PAGE_BUTTON} border-gray-200 bg-white text-gray-800 hover:border-gray-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]`}>
        {inner}
      </Link>
    );
  };
  return (
    <nav aria-label="Account pages" className="flex items-center justify-center gap-2 sm:justify-end">
      <div className="flex items-center gap-2">
        {step(result.page - 1, "Previous", "prev")}
        <span className="px-1 text-[13px] tabular-nums text-gray-600">
          Page {result.page} of {result.pageCount}
        </span>
        {step(result.page + 1, "Next", "next")}
      </div>
    </nav>
  );
}

/** The three tabs, as links (the panel works without JavaScript and every view has its own address). */
export function PlatformTabs({ tab }: { tab: PlatformTab }) {
  return (
    <nav aria-label="Platform sections">
      {/* Phones: a 2 x 2 grid, so all four tabs show without scrolling sideways. */}
      <div className="grid grid-cols-2 gap-1 rounded-3xl border border-gray-200 bg-white p-1 sm:inline-flex sm:rounded-full">
        {TABS.map((t) => {
          const on = t.id === tab;
          return (
            <Link
              key={t.id}
              href={`/platform?tab=${t.id}`}
              aria-current={on ? "page" : undefined}
              className={`inline-flex min-h-9 items-center justify-center whitespace-nowrap rounded-full px-4 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] ${on ? "bg-[var(--forest)] text-white" : "text-[var(--sage)] hover:text-[var(--ink)]"}`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** All, Registered, Email-only, Agency staff, each with its count. A pill keeps the search, plan, activity and sort, back on page 1. */
export function AccountFilters({ query, counts }: { query: AccountQuery; counts: Record<AccountFilter, number> }) {
  return (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
      {FILTERS.map((f) => {
        const on = f.id === query.show;
        return (
          <Link
            key={f.id}
            href={accountsHref(query, { show: f.id })}
            aria-current={on ? "true" : undefined}
            className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] ${on ? "border-transparent bg-[var(--tint)] text-[var(--tint-ink)]" : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"}`}
          >
            {f.label}
            <span className="tabular-nums">{counts[f.id]}</span>
          </Link>
        );
      })}
    </div>
  );
}
