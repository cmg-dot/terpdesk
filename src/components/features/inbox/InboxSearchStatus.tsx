import type { InboxSearchState } from "@/hooks/useInboxSearch";

/**
 * One quiet line under the search box saying what the list shows: the search over every email is running, its result (and when there
 * may be older matches), or that it failed and only the loaded emails were filtered. Nothing while there is no query.
 */
export function InboxSearchStatus({ query, search }: { query: string; search: InboxSearchState }) {
  if (!query.trim()) return null;
  const text = search.error
    ? search.error
    : search.searching
      ? "Searching all emails…"
      : search.results
        ? search.capped
          ? `Showing the newest ${search.results.length} matches from all emails. Add a word to narrow it.`
          : `${search.results.length} ${search.results.length === 1 ? "match" : "matches"} across all emails.`
        : null;
  if (!text) return null;
  return (
    <p role="status" aria-live="polite" data-inbox-search-status className={`border-b border-gray-100 bg-[#FBFAF7] px-4 pb-3 text-xs sm:px-5 ${search.error ? "text-amber-800" : "text-[var(--sage)]"}`}>
      {text}
    </p>
  );
}
