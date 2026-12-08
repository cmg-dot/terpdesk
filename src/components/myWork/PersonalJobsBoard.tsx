"use client";

import { useMemo, useRef, useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { AnimatePresence } from "framer-motion";
import { Download, Plus } from "lucide-react";
import { deletePersonalJob } from "@/app/actions/personalJobs";
import { MyWorkList } from "@/components/myWork/MyWorkList";
import { MyWorkPager } from "@/components/myWork/MyWorkPager";
import { MyWorkToolbar } from "@/components/myWork/MyWorkToolbar";
import { MyWorkTotals } from "@/components/myWork/MyWorkTotals";
import { PersonalJobForm } from "@/components/myWork/PersonalJobForm";
import { Reveal } from "@/components/myWork/Reveal";
import { useProLocked } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { useClockFrom } from "@/hooks/useClockFrom";
import { useHoursMotion } from "@/hooks/useHoursMotion";
import type { MileageRange } from "@/lib/mileageSummary";
import { DEFAULT_JOB_FILTERS, applyPersonalJobFilters, exportQuery, pageWindow, personalJobSettingOptions, personalJobTabCounts } from "@/lib/personalJobFilters";
import type { PersonalJobFilters } from "@/lib/personalJobFilters";
import { emptyPersonalJobForm, personalJobsInRange } from "@/lib/personalJobs";
import type { PersonalJobFormValues, PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";

interface PersonalJobsBoardProps {
  initialJobs: PersonalJobView[];
  /** Job id to "INV-0003" or "Draft" for jobs on a live invoice. */
  invoiced?: Record<string, string>;
  /** Job id to its on-site sign-off. */
  signoffs?: Record<string, SignoffMeta>;
  /** The zone a new job starts in (the interpreter's profile zone). */
  defaultTimeZone: string;
  /** When the jobs were read (ISO): the first render's clock, so the page matches the server's HTML. */
  generatedAt: string;
}

const noMatchBox = "rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-8 text-center text-sm text-[var(--sage)]";

/** My work: totals that double as the date range, search and filters, the cards, the form, and the CSV download of what is shown. */
export function PersonalJobsBoard({ initialJobs, invoiced = {}, signoffs: initialSignoffs = {}, defaultTimeZone, generatedAt }: PersonalJobsBoardProps) {
  const [jobs, setJobs] = useState<PersonalJobView[]>(initialJobs);
  const [signoffs, setSignoffs] = useState<Record<string, SignoffMeta>>(initialSignoffs);
  const signoffChanged = (jobId: string, signoff: SignoffMeta | null) =>
    setSignoffs((prev) => {
      const next = { ...prev };
      if (signoff) next[jobId] = signoff;
      else delete next[jobId];
      return next;
    });
  const [range, setRange] = useState<MileageRange>("30");
  const [filters, setFilters] = useState<PersonalJobFilters>(DEFAULT_JOB_FILTERS);
  // The panel at the top is only for a new job; an edit opens inside the job's own card.
  const [adding, setAdding] = useState<PersonalJobFormValues | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const listTop = useRef<HTMLDivElement>(null);
  const { reduce } = useHoursMotion();
  const locked = useProLocked();
  const [notice, setNotice] = useState<string | null>(null);
  // Starts at the moment the server read the jobs (so the first render matches the server's HTML), then follows the real time, so an upcoming job turns into a completed one when it ends.
  const serverNow = useMemo(() => new Date(generatedAt).getTime(), [generatedAt]);
  const nowMs = useClockFrom(serverNow);
  const inRange = useMemo(() => personalJobsInRange(jobs, range, nowMs), [jobs, range, nowMs]);
  const counts = useMemo(() => personalJobTabCounts(inRange, nowMs), [inRange, nowMs]);
  const settings = useMemo(() => personalJobSettingOptions(jobs), [jobs]);
  const matching = useMemo(() => applyPersonalJobFilters(inRange, filters, nowMs), [inRange, filters, nowMs]);

  const update = (patch: Partial<PersonalJobFilters>) => setFilters((current) => ({ ...current, ...patch }));
  const clear = () => setFilters((current) => ({ ...DEFAULT_JOB_FILTERS, tab: current.tab }));
  // A new range, tab, search, setting or sort starts at page 1 again, including one that goes back to a view seen before: the page is reset
  // as soon as the view differs from the one it was set for (adjusting state while rendering, so there is no frame on the wrong page).
  const view = `${range}|${JSON.stringify(filters)}`;
  const [pager, setPager] = useState<{ view: string; page: number }>({ view, page: 1 });
  if (pager.view !== view) setPager({ view, page: 1 });
  const slot = pageWindow(matching.length, pager.view === view ? pager.page : 1);
  const visible = matching.slice(slot.start, slot.end);
  const goToPage = (page: number) => {
    setPager({ view, page });
    // From the pager under the list, bring the top of the new page back into view (when the list top is already visible, nothing moves).
    const top = listTop.current;
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  };

  const openNew = () => {
    setNotice(null);
    setAdding(emptyPersonalJobForm(defaultTimeZone, formatInTimeZone(new Date(), defaultTimeZone, "yyyy-MM-dd")));
  };
  const openEdit = (job: PersonalJobView) => {
    setNotice(null);
    setEditingId(job.id);
  };
  const saved = (job: PersonalJobView) => {
    setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
    setNotice(editingId === job.id ? "Changes saved." : "Personal job saved.");
    if (editingId === job.id) setEditingId(null);
    else setAdding(null);
  };
  const remove = async (job: PersonalJobView): Promise<string | null> => {
    try {
      const result = await deletePersonalJob(job.id);
      if (!result.success) return result.error;
      setJobs((prev) => prev.filter((j) => j.id !== job.id));
      setNotice("Personal job deleted.");
      return null;
    } catch {
      return "Something went wrong. Please try again.";
    }
  };

  return (
    <div className="space-y-5" data-my-work="">
      <ProNotice what="personal jobs" />
      <div className="flex flex-wrap items-center gap-3">
        {!locked && (
          <button type="button" onClick={openNew} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--forest)] px-5 text-[14px] font-medium text-white transition-colors hover:opacity-90">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add a personal job
          </button>
        )}
        {matching.length > 0 && (
          <a
            href={`/api/my-work/export?${exportQuery(range, filters)}`}
            download
            aria-label={`Export CSV, ${matching.length} ${matching.length === 1 ? "job" : "jobs"} shown`}
            data-export-count={matching.length}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--banner-edge)] bg-white px-5 text-[14px] font-medium text-[var(--ink)] transition-colors hover:bg-[var(--surface)]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
            <span className="rounded-full bg-[var(--tint)] px-2 py-0.5 text-[12px] font-semibold text-[var(--tint-ink)]">{matching.length}</span>
          </a>
        )}
        {notice && <p role="status" className="text-[13px] font-medium text-[var(--tint-ink)]">{notice}</p>}
      </div>

      <AnimatePresence initial={false}>
        {adding && (
          <Reveal key="add">
            <PersonalJobForm initial={adding} onSaved={saved} onCancel={() => setAdding(null)} />
          </Reveal>
        )}
      </AnimatePresence>

      <MyWorkTotals jobs={jobs} range={range} onRange={setRange} nowMs={nowMs} />

      {jobs.length === 0 ? (
        <div data-my-work-empty="none" className="space-y-2 rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 sm:p-8">
          <h2 className="text-[16px] font-semibold text-[var(--ink)]">No personal jobs yet</h2>
          <p className="text-sm leading-relaxed text-[var(--sage)]">
            Add the work you do on your own, outside any agency, with its hours and miles. Your totals appear above, you can export everything as a CSV, and an agency
            job that overlaps one of these cannot be accepted.
          </p>
        </div>
      ) : (
        <>
          <MyWorkToolbar filters={filters} counts={counts} settings={settings} shown={matching.length} onChange={update} onClear={clear} />
          {inRange.length === 0 ? (
            <div data-my-work-empty="range" className={noMatchBox}>
              No personal jobs in this period. Choose a longer one above.
            </div>
          ) : matching.length === 0 ? (
            <div data-my-work-empty="match" className={noMatchBox}>
              <p className="font-medium text-[var(--ink)]">No personal jobs match</p>
              <p className="mt-1">Try a different search, tab or setting, or clear the filters.</p>
              <button type="button" onClick={() => setFilters(DEFAULT_JOB_FILTERS)} className="mt-4 rounded-full border border-[var(--forest)] px-5 py-1.5 text-[13px] font-medium text-[var(--forest)] hover:bg-[var(--forest)] hover:text-[var(--canvas)]">
                Clear filters
              </button>
            </div>
          ) : (
            <MyWorkList ref={listTop} jobs={visible} page={slot.page} nowMs={nowMs} editingId={editingId} invoiced={invoiced} signoffs={signoffs} onSignoffChange={signoffChanged} onEdit={openEdit} onSaved={saved} onCancelEdit={() => setEditingId(null)} onDelete={remove} />
          )}
          <MyWorkPager window={slot} total={matching.length} onPage={goToPage} />
        </>
      )}
    </div>
  );
}
