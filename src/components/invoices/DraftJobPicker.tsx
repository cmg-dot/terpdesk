"use client";

import { useEffect, useRef, useState } from "react";
import { DraftJobFilters } from "@/components/invoices/DraftJobFilters";
import { DraftJobRow } from "@/components/invoices/DraftJobRow";
import { Dropdown } from "@/components/ui/Dropdown";
import { useProLocked } from "@/components/subscription/ProContext";
import type { DraftBuilderState } from "@/hooks/useDraftBuilder";
import { revealFocusTarget } from "@/lib/focusTrap";
import { PICKER_PAGE, firstRevealedJobId, hiddenNote, pickerChange, pickerView, resultsAnnouncement } from "@/lib/invoicing/jobPicker";
import type { PickerState, SignedFilter } from "@/lib/invoicing/jobPicker";
import { MAX_LINES } from "@/lib/invoicing/limits";
import type { PayerView } from "@/lib/invoicing/types";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";

const QUIET = "inline-flex min-h-11 items-center rounded-full border border-[var(--banner-edge)] bg-white px-5 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)] sm:min-h-10";

interface Props {
  payers: PayerView[];
  jobs: PersonalJobView[];
  state: DraftBuilderState;
  setPayer: (id: string) => void;
  toggle: (jobId: string) => void;
  /** What each job would be worth under the chosen payer, ticked or not. */
  amountOf: Map<string, number>;
  signoffs: Readonly<Record<string, SignoffMeta>>;
  onAddPayer?: () => void;
}

/**
 * Who to bill and which jobs: a search, the signed-off pills, the jobs under month headings 20 at a time. The search and pills only change
 * what is shown; the ticked jobs stay on the invoice and the counter says how many are hidden.
 */
export function DraftJobPicker({ payers, jobs, state, setPayer, toggle, amountOf, signoffs, onAddPayer }: Props) {
  const locked = useProLocked();
  // A change of search or filter starts again at the first 20; a tap on what is already selected changes nothing (pickerChange).
  const [pick, setPick] = useState<PickerState>({ query: "", signed: "all", pages: 1 });
  const { query, signed, pages } = pick;
  const v = pickerView({ jobs, signoffs, selected: state.selected, query, signed, pages });
  const searchRef = useRef<HTMLInputElement>(null);
  // After Show more, the first newly shown job takes focus, so the cursor never falls to the top of the page when the button goes.
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => {
    if (!focusId) return;
    revealFocusTarget(document.querySelector<HTMLElement>(`[data-job-row="${focusId}"]`))?.focus();
    setFocusId(null);
  }, [focusId]);

  const setQuery = (next: string): void => setPick((s) => pickerChange(s, { query: next }));
  const setSigned = (next: SignedFilter): void => setPick((s) => pickerChange(s, { signed: next }));
  // Ticking or unticking never shortens the list: unticking an older draft job must not pull its row out from under the pointer.
  const onToggle = (jobId: string): void => {
    setPick((s) => ({ ...s, pages: Math.max(s.pages, Math.ceil(v.shown / PICKER_PAGE)) }));
    toggle(jobId);
  };
  const showMore = (): void => {
    const next = Math.ceil(v.shown / PICKER_PAGE) + 1;
    setPick((s) => ({ ...s, pages: next }));
    setFocusId(firstRevealedJobId(pickerView({ jobs, signoffs, selected: state.selected, query, signed, pages: next }), v.shown));
  };
  // The cursor goes back to the search, the natural next step (and Clear filters itself may be about to disappear).
  const clear = (): void => {
    setPick((s) => pickerChange(s, { query: "", signed: "all" }));
    searchRef.current?.focus();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 space-y-1.5">
          <label htmlFor="draft-payer" className="block text-[13px] font-medium text-gray-700">Bill to</label>
          <Dropdown id="draft-payer" value={state.payerId} disabled={locked} options={payers.map((p) => ({ value: p.id, label: p.name }))} onChange={setPayer} className="min-w-[16rem] max-w-full" />
        </div>
        {!locked && <button type="button" onClick={onAddPayer} className={QUIET}>+ Add payer</button>}
      </div>
      {jobs.length === 0 ? (
        <>
          <p className="text-[13px] text-[var(--sage)]" data-job-count="">{`${state.selected.length} of ${MAX_LINES} jobs`}</p>
          <p className="rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)]">You have no personal jobs to invoice. A job can be invoiced once it has ended and has time worked, and only once.</p>
        </>
      ) : (
        <>
          <DraftJobFilters
            query={query}
            signed={signed}
            counts={v.counts}
            countLine={`${state.selected.length} of ${MAX_LINES} jobs${hiddenNote(v.hiddenTicked, query, signed)}`}
            announcement={resultsAnnouncement(v, query, signed)}
            searchRef={searchRef}
            onQuery={setQuery}
            onSigned={setSigned}
            onClear={clear}
          />
          {v.matching === 0 ? (
            <div className="space-y-3 rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)]" data-no-match="">
              <p>No jobs match your search or filter.</p>
              <button type="button" onClick={clear} className={QUIET}>Clear filters</button>
            </div>
          ) : (
            <div className="space-y-5">
              {v.groups.map((group) => (
                <section key={group.key} data-month={group.key} className="space-y-2">
                  <h2 className="pl-1 text-[12px] font-semibold uppercase tracking-wide text-[var(--sage)]">{group.heading}</h2>
                  <ul className="space-y-2" role="list">
                    {group.jobs.map((job) => (
                      <DraftJobRow key={job.id} job={job} checked={state.selected.includes(job.id)} locked={locked} signed={Boolean(signoffs[job.id])} amountCents={amountOf.get(job.id)} onToggle={() => onToggle(job.id)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
          {v.left > 0 && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                data-show-more=""
                onClick={showMore}
                className="min-h-11 rounded-full border border-[var(--forest)] px-6 text-[13px] font-medium text-[var(--forest)] transition-colors hover:bg-[var(--forest)] hover:text-[var(--canvas)]"
              >
                {`Show ${Math.min(PICKER_PAGE, v.left)} more (${v.left} left)`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
