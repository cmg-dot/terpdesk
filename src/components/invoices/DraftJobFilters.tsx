"use client";

import type { RefObject } from "react";
import { motion } from "framer-motion";
import { SearchField } from "@/components/ui/SearchField";
import { useHoursMotion } from "@/hooks/useHoursMotion";
import { SIGNED_FILTERS, SIGNED_FILTER_LABELS } from "@/lib/invoicing/jobPicker";
import type { SignedFilter } from "@/lib/invoicing/jobPicker";
import { MAX_JOB_QUERY } from "@/lib/personalJobFilters";

interface Props {
  query: string;
  signed: SignedFilter;
  counts: Record<SignedFilter, number>;
  /** "3 of 100 jobs, 1 hidden by your search" */
  countLine: string;
  /** "2 jobs match your search." while a search or filter is on, else "". Read out politely, never shown. */
  announcement: string;
  searchRef?: RefObject<HTMLInputElement>;
  onQuery: (query: string) => void;
  onSigned: (signed: SignedFilter) => void;
  onClear: () => void;
}

/** The search (press "/" to jump to it, Escape to clear), the All / Signed off / Not signed off pills, and the job counter with Clear filters. */
export function DraftJobFilters({ query, signed, counts, countLine, announcement, searchRef, onQuery, onSigned, onClear }: Props) {
  const { reduce, transition } = useHoursMotion();
  const active = query.trim() !== "" || signed !== "all";
  return (
    <div className="space-y-3" data-job-filters="">
      <SearchField value={query} onChange={onQuery} maxLength={MAX_JOB_QUERY} placeholder="Search label or setting" ariaLabel="Search jobs to invoice" inputRef={searchRef} />
      <p role="status" aria-live="polite" className="sr-only" data-job-results="">{announcement}</p>
      <div role="group" aria-label="Show jobs" className="flex flex-wrap gap-1 rounded-3xl bg-[var(--surface)] p-1 sm:w-fit sm:rounded-full">
        {SIGNED_FILTERS.map((key) => {
          const on = signed === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              data-signed-filter={key}
              onClick={() => onSigned(key)}
              className={`relative flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition-colors sm:min-h-9 sm:flex-none sm:px-4 ${on ? "text-white" : "text-[var(--sage)] hover:text-[var(--ink)]"}`}
            >
              {on && <motion.span layoutId="job-picker-filter" transition={reduce ? { duration: 0 } : transition(0.2)} className="absolute inset-0 rounded-full bg-[var(--pill)] shadow-sm" />}
              <span className="relative">{SIGNED_FILTER_LABELS[key]}</span>
              <span className="relative font-normal opacity-80">{counts[key]}</span>
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-1">
        <p className="text-[13px] text-[var(--sage)]" aria-live="polite" data-job-count="">{countLine}</p>
        {active && (
          <button type="button" onClick={onClear} className="inline-flex min-h-[44px] items-center text-[13px] font-medium text-[var(--forest)] underline-offset-4 hover:underline">
            Clear filters
          </button>
        )}
      </div>
    </div>
  );
}
