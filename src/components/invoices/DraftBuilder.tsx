"use client";

import { Dropdown } from "@/components/ui/Dropdown";
import { useProLocked } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import type { DraftBuilderState } from "@/hooks/useDraftBuilder";
import { formatCents } from "@/lib/billing/money";
import { lineDate, timeRange } from "@/lib/invoicing/format";
import { MAX_LINES } from "@/lib/invoicing/limits";
import { draftPreview } from "@/lib/invoicing/preview";
import type { PayerView } from "@/lib/invoicing/types";
import { hoursLabel } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";

const LINK = "inline-flex min-h-11 items-center rounded-full border border-[var(--banner-edge)] bg-white px-5 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)] sm:min-h-10";
const BUTTON = "inline-flex min-h-11 items-center justify-center rounded-full bg-[var(--forest)] px-6 text-[14px] font-medium text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-10";

interface Props {
  payers: PayerView[];
  /** The jobs that can go on this invoice (ended, with time worked, not on another live invoice). */
  jobs: PersonalJobView[];
  state: DraftBuilderState;
  setPayer: (id: string) => void;
  toggle: (jobId: string) => void;
  save: () => Promise<void>;
  /** Opens the payer sheet in place (the builder's client half owns it). */
  onAddPayer?: () => void;
}

/** Choose a payer and tick the jobs; the amounts and the total follow live. The invoice is only a draft until it is marked sent. */
export function DraftBuilder({ payers, jobs, state, setPayer, toggle, save, onAddPayer }: Props) {
  const locked = useProLocked();
  const payer = payers.find((p) => p.id === state.payerId) ?? null;
  const preview = draftPreview(payer, jobs, state.selected);
  // Every job shows what it would be worth under this payer, ticked or not, so the choice can be made from the list.
  const amountOf = new Map(draftPreview(payer, jobs, jobs.map((j) => j.id)).lines.map((l) => [l.job.id, l.amounts.amountCents]));

  if (payers.length === 0) {
    return (
      <div className="space-y-4" data-draft-builder="">
        <ProNotice what="invoices" />
        <p className="rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)]">Add a payer first. A payer is the organization you bill, with the rate you charge it.</p>
        {!locked && <button type="button" onClick={onAddPayer} className={LINK}>Add a payer</button>}
      </div>
    );
  }
  return (
    <div className="space-y-5" data-draft-builder="">
      <ProNotice what="invoices" />
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <label htmlFor="draft-payer" className="block text-[13px] font-medium text-gray-700">Bill to</label>
          <Dropdown id="draft-payer" value={state.payerId} disabled={locked} options={payers.map((p) => ({ value: p.id, label: p.name }))} onChange={setPayer} className="min-w-[16rem]" />
        </div>
        {!locked && <button type="button" onClick={onAddPayer} className={LINK}>+ Add payer</button>}
      </div>
      {jobs.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)]">You have no personal jobs to invoice. A job can be invoiced once it has ended and has time worked, and only once.</p>
      ) : (
        <ul className="space-y-2" role="list">
          {jobs.map((job) => {
            const checked = state.selected.includes(job.id);
            return (
              <li key={job.id}>
                <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border bg-white p-3 sm:p-4 ${checked ? "border-[var(--forest)]" : "border-[var(--banner-edge)]"}`}>
                  <input type="checkbox" checked={checked} disabled={locked} onChange={() => toggle(job.id)} className="mt-1 h-5 w-5 shrink-0 accent-[var(--forest)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-medium text-[var(--ink)]">{lineDate(job)} · {timeRange(job)}</span>
                    <span className="block text-[12px] text-[var(--sage)]">{[job.setting, `${hoursLabel(job.workedMinutes)} worked`, job.countedMiles !== null ? `${job.countedMiles.toFixed(1)} mi` : ""].filter(Boolean).join(" · ")}</span>
                  </span>
                  {amountOf.has(job.id) && <span className={`text-[14px] font-semibold ${checked ? "text-[var(--ink)]" : "text-[var(--sage)]"}`}>{formatCents(amountOf.get(job.id) ?? 0)}</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--banner-edge)] bg-white p-4">
        <p className="text-[13px] text-[var(--sage)]" data-job-count="">{state.selected.length} of {MAX_LINES} jobs</p>
        <p className="text-[18px] font-semibold text-[var(--ink)]" data-draft-total="">{formatCents(preview.totals.totalCents)}</p>
      </div>
      {(preview.problem || state.error) && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{state.error || preview.problem}</p>}
      {!locked && (
        <button type="button" onClick={() => void save()} disabled={state.saving || state.selected.length === 0 || preview.problem !== null} className={BUTTON}>
          {state.saving ? "Saving..." : "Save draft"}
        </button>
      )}
    </div>
  );
}
