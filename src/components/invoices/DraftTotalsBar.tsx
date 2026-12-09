"use client";

import { useProLocked } from "@/components/subscription/ProContext";
import { formatCents } from "@/lib/billing/money";

interface Props {
  count: number;
  totalCents: number;
  canSave: boolean;
  saving: boolean;
  onPreview: () => void;
  onSave: () => void;
}

const BASE = "inline-flex min-h-11 items-center justify-center rounded-full px-4 text-[14px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Below 1280: the running total, the paper (in a sheet) and Save draft stay in reach however long the job list is. It sits on the bottom
 * navigation on a phone and at the bottom of the screen from 768 (beside the sidebar).
 */
export function DraftTotalsBar({ count, totalCents, canSave, saving, onPreview, onSave }: Props) {
  const locked = useProLocked();
  return (
    <div data-totals-bar="" className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0.5rem))] z-30 border-t border-[var(--banner-edge)] bg-white/95 backdrop-blur md:bottom-0 md:left-64 xl:hidden">
      <div className="mx-auto flex max-w-[1000px] items-center gap-2 px-4 py-2.5 sm:px-6">
        <p aria-live="polite" className="min-w-0 flex-1 truncate text-[14px] font-semibold text-[var(--ink)]">
          {count} job{count === 1 ? "" : "s"} · {formatCents(totalCents)}
        </p>
        <button type="button" onClick={onPreview} className={`${BASE} border border-[var(--banner-edge)] bg-white text-[var(--ink)] hover:bg-[var(--surface)]`}>Preview</button>
        {!locked && (
          <button type="button" onClick={onSave} disabled={!canSave || saving} className={`${BASE} bg-[var(--forest)] text-white hover:opacity-90`}>
            {saving ? "Saving..." : "Save draft"}
          </button>
        )}
      </div>
    </div>
  );
}
