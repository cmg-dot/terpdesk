"use client";

import { motion } from "framer-motion";
import { CustomSelect } from "@/components/ui/CustomSelect";
import { SearchField } from "@/components/ui/SearchField";
import { useHoursMotion } from "@/hooks/useHoursMotion";
import { JOB_SORTS, JOB_SORT_LABELS, JOB_TABS, JOB_TAB_LABELS, MAX_JOB_QUERY, hasActiveJobFilters } from "@/lib/personalJobFilters";
import type { JobSort, JobTabCounts, PersonalJobFilters } from "@/lib/personalJobFilters";

interface Props {
  filters: PersonalJobFilters;
  counts: JobTabCounts;
  settings: string[];
  shown: number;
  onChange: (patch: Partial<PersonalJobFilters>) => void;
  onClear: () => void;
}

/** Search (press "/" to jump to it, Escape to clear), the All / Upcoming / Completed tabs, the setting and sort choices, and "Showing X of Y". */
export function MyWorkToolbar({ filters, counts, settings, shown, onChange, onClear }: Props) {
  const { reduce, transition } = useHoursMotion();
  const sortLabels = JOB_SORTS.map((key) => JOB_SORT_LABELS[key]);
  const sortFromLabel = (label: string): JobSort => JOB_SORTS.find((key) => JOB_SORT_LABELS[key] === label) ?? "newest";

  return (
    <div className="space-y-3" data-my-work-toolbar="">
      <SearchField value={filters.query} onChange={(query) => onChange({ query })} maxLength={MAX_JOB_QUERY} placeholder="Search label or setting" ariaLabel="Search personal jobs" />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Show personal jobs" className="flex flex-wrap gap-1 rounded-3xl bg-[var(--surface)] p-1 lg:w-auto lg:rounded-full">
          {JOB_TABS.map((tab) => {
            const active = filters.tab === tab;
            return (
              <button
                key={tab}
                type="button"
                aria-pressed={active}
                data-tab={tab}
                onClick={() => onChange({ tab })}
                className={`relative flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] sm:min-h-9 sm:px-4 font-medium transition-colors lg:flex-none ${active ? "text-white" : "text-[var(--sage)] hover:text-[var(--ink)]"}`}
              >
                {active && <motion.span layoutId="my-work-tab" transition={reduce ? { duration: 0 } : transition(0.2)} className="absolute inset-0 rounded-full bg-[var(--pill)] shadow-sm" />}
                <span className="relative">{JOB_TAB_LABELS[tab]}</span>
                <span className="relative font-normal opacity-80">{counts[tab]}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:w-[28rem]">
          <CustomSelect ariaLabel="Setting" options={settings} value={filters.setting} onChange={(setting) => onChange({ setting })} />
          <CustomSelect ariaLabel="Sort by" options={sortLabels} value={JOB_SORT_LABELS[filters.sort]} onChange={(label) => onChange({ sort: sortFromLabel(label) })} />
        </div>
      </div>

      <p className="flex items-center gap-3 pl-1 text-[13px] text-[var(--sage)]" aria-live="polite" data-my-work-count="">
        Showing {shown} of {counts[filters.tab]}
        {hasActiveJobFilters(filters) && (
          <button type="button" onClick={onClear} className="font-medium text-[var(--forest)] underline-offset-4 hover:underline">
            Clear filters
          </button>
        )}
      </p>
    </div>
  );
}
