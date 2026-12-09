"use client";

import { CheckCircle2 } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { useProLocked } from "@/components/subscription/ProContext";
import type { DraftBuilderState } from "@/hooks/useDraftBuilder";
import { formatCents } from "@/lib/billing/money";
import { MAX_LINES } from "@/lib/invoicing/limits";
import type { PayerView } from "@/lib/invoicing/types";
import { hoursLabel, personalJobWhen } from "@/lib/personalJobs";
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

/** Who to bill and which jobs: each row says when (as the job cards do), what was worked, what it is worth, and whether it is signed off. */
export function DraftJobPicker({ payers, jobs, state, setPayer, toggle, amountOf, signoffs, onAddPayer }: Props) {
  const locked = useProLocked();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 space-y-1.5">
          <label htmlFor="draft-payer" className="block text-[13px] font-medium text-gray-700">Bill to</label>
          <Dropdown id="draft-payer" value={state.payerId} disabled={locked} options={payers.map((p) => ({ value: p.id, label: p.name }))} onChange={setPayer} className="min-w-[16rem] max-w-full" />
        </div>
        {!locked && <button type="button" onClick={onAddPayer} className={QUIET}>+ Add payer</button>}
      </div>
      <p className="text-[13px] text-[var(--sage)]" data-job-count="">{state.selected.length} of {MAX_LINES} jobs</p>
      {jobs.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)]">You have no personal jobs to invoice. A job can be invoiced once it has ended and has time worked, and only once.</p>
      ) : (
        <ul className="space-y-2" role="list">
          {jobs.map((job) => {
            const checked = state.selected.includes(job.id);
            return (
              <li key={job.id} data-job-row={job.id}>
                <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border bg-white p-3 transition-colors sm:p-4 ${checked ? "border-[var(--forest)]" : "border-[var(--banner-edge)] hover:bg-[var(--surface)]"}`}>
                  <input type="checkbox" checked={checked} disabled={locked} onChange={() => toggle(job.id)} className="mt-1 h-5 w-5 shrink-0 accent-[var(--forest)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[14px] font-medium text-[var(--ink)]">{personalJobWhen(job)}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--sage)]">
                      <span>{[job.setting, `${hoursLabel(job.workedMinutes)} worked`, job.countedMiles !== null ? `${job.countedMiles.toFixed(1)} mi` : ""].filter(Boolean).join(" · ")}</span>
                      {signoffs[job.id] && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Signed off
                        </span>
                      )}
                    </span>
                  </span>
                  {amountOf.has(job.id) && <span className={`shrink-0 text-[14px] font-semibold ${checked ? "text-[var(--ink)]" : "text-[var(--sage)]"}`}>{formatCents(amountOf.get(job.id) ?? 0)}</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
