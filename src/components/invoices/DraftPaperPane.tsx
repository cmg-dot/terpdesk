"use client";

import { InvoicePreview } from "@/components/invoices/InvoicePreview";
import { useProLocked } from "@/components/subscription/ProContext";
import { SCROLLBAR_CLASS } from "@/components/ui/popoverStyles";
import { formatCents } from "@/lib/billing/money";
import type { InvoiceDetail, SettingsView } from "@/lib/invoicing/types";

interface Props {
  paper: InvoiceDetail;
  settings: SettingsView | null;
  /** Why it cannot be saved (a limit, or the server's answer), or "". */
  problem: string;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
}

/** From 1280: the invoice as it will look, beside the job list, in its own scrolling column (below the sticky page header), with the total and Save draft at its foot. */
export function DraftPaperPane({ paper, settings, problem, canSave, saving, onSave }: Props) {
  const locked = useProLocked();
  return (
    <aside data-paper-pane="" aria-label="Invoice preview" className="sticky top-24 hidden self-start xl:block">
      <div className="flex max-h-[calc(100vh-7rem)] flex-col overflow-hidden rounded-2xl border border-[var(--banner-edge)] bg-[var(--canvas)]">
      <div className={`min-h-0 flex-1 overflow-y-auto p-3 ${SCROLLBAR_CLASS}`}>
        <InvoicePreview invoice={paper} settings={settings} compact live />
      </div>
      <div className="space-y-2 border-t border-[var(--banner-edge)] bg-white p-4">
        {problem && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{problem}</p>}
        <div className="flex items-center justify-between gap-3">
          <p aria-live="polite" className="text-[13px] text-[var(--sage)]">Total due <span className="ml-1 text-[18px] font-semibold text-[var(--ink)]">{formatCents(paper.totalCents)}</span></p>
          {!locked && (
            <button type="button" onClick={onSave} disabled={!canSave || saving} className="inline-flex min-h-10 items-center justify-center rounded-full bg-[var(--forest)] px-6 text-[14px] font-medium text-white transition-colors hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50">
              {saving ? "Saving..." : "Save draft"}
            </button>
          )}
        </div>
      </div>
      </div>
    </aside>
  );
}
