import { matchesJobQuery } from "@/lib/personalJobFilters";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";

/**
 * What the New invoice picker shows: the jobs that match the search and the signed-off filter, in pages of 20 under month headings.
 * Pure: the ticked jobs live in the builder, so a filter never changes what goes on the invoice, it only says how many it hides.
 */

export type SignedFilter = "all" | "signed" | "unsigned";
export const SIGNED_FILTERS: readonly SignedFilter[] = ["all", "signed", "unsigned"];
export const SIGNED_FILTER_LABELS: Record<SignedFilter, string> = { all: "All", signed: "Signed off", unsigned: "Not signed off" };
export const PICKER_PAGE = 20;

export interface MonthGroup {
  /** "2026-10" */
  key: string;
  /** "October 2026" */
  heading: string;
  jobs: PersonalJobView[];
}

export interface PickerView {
  groups: MonthGroup[];
  /** How many jobs that match the search each filter would show. */
  counts: Record<SignedFilter, number>;
  matching: number;
  shown: number;
  left: number;
  /** Ticked jobs the search or filter is hiding (they stay on the invoice). */
  hiddenTicked: number;
}

interface Input {
  /** Newest first, as the loader returns them. */
  jobs: readonly PersonalJobView[];
  signoffs: Readonly<Record<string, SignoffMeta>>;
  selected: readonly string[];
  query: string;
  signed: SignedFilter;
  /** How many pages of 20 are open. */
  pages: number;
}

// Two formatters per time zone, built once and kept, so typing in the search never builds another.
const formatters = new Map<string, { long: Intl.DateTimeFormat; numeric: Intl.DateTimeFormat }>();
function formattersFor(timeZone: string): { long: Intl.DateTimeFormat; numeric: Intl.DateTimeFormat } {
  let found = formatters.get(timeZone);
  if (!found) {
    found = {
      long: new Intl.DateTimeFormat("en-US", { timeZone, month: "long", year: "numeric" }),
      numeric: new Intl.DateTimeFormat("en-US", { timeZone, month: "2-digit", year: "numeric" }),
    };
    formatters.set(timeZone, found);
  }
  return found;
}

/** The month a job falls in, read in the job's own time zone (the zone its date line uses). */
function monthOf(job: PersonalJobView): { key: string; heading: string } {
  const start = new Date(job.startsAt);
  const { long, numeric } = formattersFor(job.timeZone);
  const parts = numeric.formatToParts(start);
  const part = (type: "year" | "month"): string => parts.find((p) => p.type === type)?.value ?? "";
  return { key: `${part("year")}-${part("month")}`, heading: long.format(start) };
}

export function pickerView({ jobs, signoffs, selected, query, signed, pages }: Input): PickerView {
  const searched = jobs.filter((job) => matchesJobQuery(job, query));
  const isSigned = (job: PersonalJobView): boolean => Boolean(signoffs[job.id]);
  const signedCount = searched.filter(isSigned).length;
  const counts = { all: searched.length, signed: signedCount, unsigned: searched.length - signedCount };
  const matching = signed === "all" ? searched : searched.filter((job) => isSigned(job) === (signed === "signed"));

  const ticked = new Set(selected);
  // Show more never cuts off a ticked job: an older draft's jobs are all in view when it opens.
  let lastTicked = -1;
  matching.forEach((job, i) => {
    if (ticked.has(job.id)) lastTicked = i;
  });
  const shown = Math.min(matching.length, Math.max(Math.max(1, pages) * PICKER_PAGE, lastTicked + 1));

  const groups: MonthGroup[] = [];
  const seen = new Map<string, number>();
  for (const job of matching.slice(0, shown)) {
    const { key, heading } = monthOf(job);
    const last = groups[groups.length - 1];
    if (last?.heading === heading) {
      last.jobs.push(job);
      continue;
    }
    // Jobs in different zones can straddle a month end and bring a month back (Oct, Nov, Oct): its second group gets its own key.
    const times = (seen.get(key) ?? 0) + 1;
    seen.set(key, times);
    groups.push({ key: times === 1 ? key : `${key}-${times}`, heading, jobs: [job] });
  }

  const matchingIds = new Set(matching.map((job) => job.id));
  const hiddenTicked = jobs.filter((job) => ticked.has(job.id) && !matchingIds.has(job.id)).length;
  return { groups, counts, matching: matching.length, shown, left: matching.length - shown, hiddenTicked };
}

/** What the search and pills hold, and how many pages of 20 are open. */
export interface PickerState {
  query: string;
  signed: SignedFilter;
  pages: number;
}

/**
 * A change of search or filter starts again at the first 20. A change to what is already there (a tap on the selected pill, Clear
 * filters on a clear view) is no change at all: the same state comes back, so Show more is kept.
 */
export function pickerChange(state: PickerState, change: Partial<Pick<PickerState, "query" | "signed">>): PickerState {
  const query = change.query ?? state.query;
  const signed = change.signed ?? state.signed;
  if (query === state.query && signed === state.signed) return state;
  return { query, signed, pages: 1 };
}

/** The job at this position among those shown (where focus goes after Show more), or null past the end. */
export function firstRevealedJobId(view: PickerView, index: number): string | null {
  let left = index;
  for (const group of view.groups) {
    if (left < group.jobs.length) return group.jobs[left].id;
    left -= group.jobs.length;
  }
  return null;
}

/** What a screen reader hears while a search or filter is on: "2 jobs match your search." or "42 jobs match your filter. Showing 20." */
export function resultsAnnouncement(view: PickerView, query: string, signed: SignedFilter): string {
  const searching = query.trim() !== "";
  const filtering = signed !== "all";
  if (!searching && !filtering) return "";
  const by = searching && filtering ? "your search and filter" : searching ? "your search" : "your filter";
  if (view.matching === 0) return `No jobs match ${by}.`;
  const count = view.matching === 1 ? "1 job matches" : `${view.matching} jobs match`;
  return `${count} ${by}.${view.shown < view.matching ? ` Showing ${view.shown}.` : ""}`;
}

/** ", 1 hidden by your search", added to the job counter only while the search or filter hides a ticked job. */
export function hiddenNote(hidden: number, query: string, signed: SignedFilter): string {
  if (hidden <= 0) return "";
  const searching = query.trim() !== "";
  const filtering = signed !== "all";
  const by = searching && filtering ? "your search and filter" : searching ? "your search" : "your filter";
  return `, ${hidden} hidden by ${by}`;
}
