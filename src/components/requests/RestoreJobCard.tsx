"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { restoreJob } from "@/app/actions/restoreJob";

/**
 * On a cancelled job (not a void or a return): "Restore job" undoes the cancellation after one confirmation (lib/restoreJob.ts).
 */
export function RestoreJobCard({ requestId, onRestored }: { requestId: string; onRestored: (message: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const restore = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await restoreJob(requestId).catch(() => null);
    setBusy(false);
    if (result?.success) {
      setConfirming(false);
      onRestored(result.message);
    } else {
      setError(result?.error ?? "We could not restore the job. Please try again.");
    }
  };

  return (
    <div data-restore-job="" className="rounded-2xl border border-gray-200 bg-white px-6 py-4 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[var(--ink)]">
          <span className="font-semibold">Cancelled by mistake?</span>{" "}
          <span className="text-[var(--sage)]">Restore the job. Interpreters who are still free are booked again, and any position whose interpreter is no longer free reopens.</span>
        </p>
        {!confirming && (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-[var(--ink)] transition-colors hover:bg-gray-50"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Restore job
          </button>
        )}
      </div>
      {confirming && (
        <div role="alertdialog" aria-label="Confirm restoring this job" className="mt-3 rounded-xl bg-[var(--tint)] p-4 text-[var(--ink)]">
          <p className="font-medium">Restore this job now?</p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--sage)]">Each interpreter booked again gets a &quot;Job restored&quot; notice and email. Offers that were open when it was cancelled stay closed.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={() => void restore()} disabled={busy} className="rounded-full bg-[var(--forest)] px-5 py-2 text-sm font-medium text-white hover:bg-[var(--forest-hover)] disabled:opacity-60">
              {busy ? "Restoring…" : "Yes, restore job"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="rounded-full border border-gray-300 bg-white px-5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-60">
              Keep it cancelled
            </button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
