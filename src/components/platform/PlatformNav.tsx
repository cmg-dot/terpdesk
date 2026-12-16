import Link from "next/link";
import { FILTERS, TABS } from "@/lib/platform/accounts";
import type { AccountFilter, PlatformTab } from "@/lib/platform/accounts";

/** The three tabs, as links (the panel works without JavaScript and every view has its own address). */
export function PlatformTabs({ tab }: { tab: PlatformTab }) {
  return (
    <nav aria-label="Platform sections" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="inline-flex gap-1 rounded-full border border-gray-200 bg-white p-1">
        {TABS.map((t) => {
          const on = t.id === tab;
          return (
            <Link
              key={t.id}
              href={`/platform?tab=${t.id}`}
              aria-current={on ? "page" : undefined}
              className={`inline-flex min-h-9 items-center whitespace-nowrap rounded-full px-4 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] ${on ? "bg-[var(--forest)] text-white" : "text-[var(--sage)] hover:text-[var(--ink)]"}`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** All, Registered, Email-only, Agency staff, each with its count. */
export function AccountFilters({ filter, counts }: { filter: AccountFilter; counts: Record<AccountFilter, number> }) {
  return (
    <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
      {FILTERS.map((f) => {
        const on = f.id === filter;
        return (
          <Link
            key={f.id}
            href={`/platform?tab=accounts&show=${f.id}`}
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
