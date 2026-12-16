"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, X } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { ACTIVITY_FILTERS, DEFAULT_QUERY, PLAN_FILTERS, SORTS, accountsHref } from "@/lib/platform/accountQuery";
import type { AccountQuery, AccountSort, ActivityFilter, PlanFilter } from "@/lib/platform/accountQuery";

/** How long typing pauses before the search runs. */
const SEARCH_DELAY_MS = 350;

const options = <T extends string>(list: { id: T; label: string }[]) => list.map((o) => ({ value: o.id, label: o.label }));

/**
 * The search box and the Plan, Activity and Sort menus above the account list. Every change becomes the page's URL (lib/platform/
 * accountQuery.ts), which takes the list back to page 1; the server does the filtering.
 */
export function AccountControls({ query }: { query: AccountQuery }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState(query.q);

  // A new address (Back, a pill, Clear) puts its own search in the box.
  useEffect(() => setText(query.q), [query.q]);

  useEffect(() => {
    if (text.trim() === query.q) return;
    const timer = window.setTimeout(() => router.replace(accountsHref(query, { q: text.trim() })), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text, query, router]);

  const go = (patch: Partial<AccountQuery>) => router.push(accountsHref(query, patch));
  const narrowed = query.q !== "" || query.plan !== "all" || query.activity !== "any" || query.sort !== "recent";

  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <form
        role="search"
        className="relative min-w-0 flex-1"
        onSubmit={(e) => {
          e.preventDefault();
          router.replace(accountsHref(query, { q: text.trim() }));
        }}
      >
        <label htmlFor={`${id}-q`} className="sr-only">Search accounts by name or email</label>
        <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-600" />
        <input
          id={`${id}-q`}
          type="search"
          value={text}
          maxLength={100}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search by name or email"
          className="h-10 w-full rounded-full border border-gray-200 bg-white pl-10 pr-4 text-sm text-gray-900 placeholder:text-[var(--placeholder)] focus-visible:border-[var(--forest)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]/20"
        />
      </form>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Dropdown id={`${id}-plan`} variant="pill" ariaLabel="Plan" value={query.plan} options={options(PLAN_FILTERS)} onChange={(v) => go({ plan: v as PlanFilter })} />
        <Dropdown id={`${id}-activity`} variant="pill" ariaLabel="Activity" value={query.activity} options={options(ACTIVITY_FILTERS)} onChange={(v) => go({ activity: v as ActivityFilter })} />
        <Dropdown id={`${id}-sort`} variant="pill" ariaLabel="Sort" value={query.sort} options={options(SORTS)} onChange={(v) => go({ sort: v as AccountSort })} />
        {narrowed && (
          <Link
            href={accountsHref({ ...DEFAULT_QUERY, show: query.show }, { show: query.show })}
            className="inline-flex min-h-9 items-center justify-center gap-1 rounded-full px-3 text-[13px] font-medium text-[var(--accent-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
            Clear
          </Link>
        )}
      </div>
    </div>
  );
}
