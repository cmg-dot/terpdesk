"use client";

import { useEffect, useRef, useState } from "react";
import { searchInboxEmails } from "@/app/actions/inbox";
import type { InboxListItem } from "@/types/inbox";

const DEBOUNCE_MS = 300;
const FAILED = "Search could not reach the server. Showing matches from the newest emails only.";

export interface InboxSearchState {
  /** The database's matches for the current query, or null while there is no query, it is still running, or it failed. */
  results: InboxListItem[] | null;
  /** There may be older matches than the newest 500 returned. */
  capped: boolean;
  searching: boolean;
  error: string | null;
}

/**
 * Searches every stored email (searchInboxEmails) a moment after typing stops. Only the latest query may fill the results, so a slow
 * earlier answer never replaces a newer one. With no query it does nothing and the page shows the list it loaded.
 */
export function useInboxSearch(query: string): InboxSearchState {
  const [state, setState] = useState<InboxSearchState>({ results: null, capped: false, searching: false, error: null });
  const latest = useRef(0);
  const q = query.trim();

  useEffect(() => {
    const run = ++latest.current;
    if (!q) {
      setState({ results: null, capped: false, searching: false, error: null });
      return;
    }
    setState({ results: null, capped: false, searching: true, error: null });
    const timer = setTimeout(async () => {
      try {
        const result = await searchInboxEmails(q);
        if (run !== latest.current) return;
        setState(result.success ? { results: result.emails, capped: result.capped, searching: false, error: null } : { results: null, capped: false, searching: false, error: result.error });
      } catch {
        if (run === latest.current) setState({ results: null, capped: false, searching: false, error: FAILED });
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [q]);

  return state;
}
