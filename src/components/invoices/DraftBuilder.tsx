"use client";

import { useState } from "react";
import { DraftJobPicker } from "@/components/invoices/DraftJobPicker";
import { DraftPaperPane } from "@/components/invoices/DraftPaperPane";
import { DraftTotalsBar } from "@/components/invoices/DraftTotalsBar";
import { InvoicePreview } from "@/components/invoices/InvoicePreview";
import { useProLocked } from "@/components/subscription/ProContext";
import { ProNotice } from "@/components/subscription/ProNotice";
import { Sheet } from "@/components/ui/Sheet";
import type { DraftBuilderState } from "@/hooks/useDraftBuilder";
import { draftPaper } from "@/lib/invoicing/draftPaper";
import { draftPreview } from "@/lib/invoicing/preview";
import type { PayerView, SettingsView } from "@/lib/invoicing/types";
import type { PersonalJobView } from "@/lib/personalJobs";
import type { SignoffMeta } from "@/lib/signoffs/rules";

const LINK = "inline-flex min-h-11 items-center rounded-full border border-[var(--banner-edge)] bg-white px-5 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--surface)] sm:min-h-10";
const NO_SIGNOFFS: Readonly<Record<string, SignoffMeta>> = {};

interface Props {
  payers: PayerView[];
  /** The jobs that can go on this invoice (ended, with time worked, not on another live invoice). */
  jobs: PersonalJobView[];
  /** The business details, for the paper's From block. */
  settings?: SettingsView | null;
  /** The jobs' sign-offs (names and times), keyed by job id. */
  signoffs?: Readonly<Record<string, SignoffMeta>>;
  state: DraftBuilderState;
  setPayer: (id: string) => void;
  toggle: (jobId: string) => void;
  save: () => Promise<void>;
  /** Opens the payer sheet in place (the builder's client half owns it). */
  onAddPayer?: () => void;
}

/**
 * Choose a payer and tick the jobs; the invoice follows live. From 1280 the paper sits beside the list; below it a totals bar keeps the total,
 * Preview and Save draft in reach. The invoice is only a draft until it is marked sent.
 */
export function DraftBuilder({ payers, jobs, settings = null, signoffs = NO_SIGNOFFS, state, setPayer, toggle, save, onAddPayer }: Props) {
  const locked = useProLocked();
  const [previewing, setPreviewing] = useState(false);
  const payer = payers.find((p) => p.id === state.payerId) ?? null;
  const preview = draftPreview(payer, jobs, state.selected);
  const paper = draftPaper(payer, jobs, state.selected, signoffs);
  // Every job shows what it would be worth under this payer, ticked or not, so the choice can be made from the list.
  const amountOf = new Map(draftPreview(payer, jobs, jobs.map((j) => j.id)).lines.map((l) => [l.job.id, l.amounts.amountCents]));
  const problem = state.error || preview.problem || "";
  const canSave = state.selected.length > 0 && preview.problem === null;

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
    <div className="space-y-5 pb-28 xl:pb-0" data-draft-builder="">
      <ProNotice what="invoices" />
      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)] xl:items-start xl:gap-6">
        <div className="space-y-4">
          <DraftJobPicker payers={payers} jobs={jobs} state={state} setPayer={setPayer} toggle={toggle} amountOf={amountOf} signoffs={signoffs} onAddPayer={onAddPayer} />
          {problem && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800 xl:hidden">{problem}</p>}
        </div>
        <DraftPaperPane paper={paper} settings={settings} problem={problem} canSave={canSave} saving={state.saving} onSave={() => void save()} />
      </div>
      <DraftTotalsBar count={state.selected.length} totalCents={preview.totals.totalCents} canSave={canSave} saving={state.saving} onPreview={() => setPreviewing(true)} onSave={() => void save()} />
      <Sheet open={previewing} onClose={() => setPreviewing(false)} title="Invoice preview" description="How the invoice will look. It is only a draft until you mark it sent." size="lg">
        <InvoicePreview invoice={paper} settings={settings} compact live />
      </Sheet>
    </div>
  );
}
