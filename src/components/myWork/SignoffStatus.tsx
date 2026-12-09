"use client";

import { useState } from "react";
import { formatInTimeZone } from "date-fns-tz";
import { CheckCircle2, ChevronDown, Lock } from "lucide-react";
import { removeJobSignoff } from "@/app/actions/jobSignoff";
import { HOURS_LOCKED_NOTE, REMOVE_CONFIRM, removeBlockedText } from "@/lib/signoffs/copy";
import type { SignoffMeta } from "@/lib/signoffs/rules";
import { submitSafely } from "@/lib/submitSafely";

const BUTTON = "min-h-11 rounded-full px-4 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] disabled:opacity-50 sm:min-h-9";

/** The "Signed off" badge beside the title: a button that shows or hides who signed, the hours lock and Remove. */
export function SignedOffToggle({ expanded, controls, onToggle }: { expanded: boolean; controls: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onToggle}
      className="inline-flex min-h-11 items-center gap-1 sm:min-h-8 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
    >
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      Signed off
      <ChevronDown className={`h-3.5 w-3.5 transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>
  );
}

interface DetailsProps {
  id: string;
  signoff: SignoffMeta;
  jobId: string;
  /** The invoice the job is on ("INV-0047" or "Draft"): removal is then refused, so the reason shows instead of the button. */
  invoicedLabel?: string;
  onRemoved: () => void;
  onError: (message: string) => void;
}

/** Who signed and when, that the hours are locked, and Remove (two steps, as it cannot be taken again once the signer has left). */
export function SignoffDetails({ id, signoff, jobId, invoicedLabel, onRemoved, onError }: DetailsProps) {
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [removingSignoff, setRemovingSignoff] = useState(false);
  const blocked = removeBlockedText(invoicedLabel);

  const removeSignoff = async (): Promise<void> => {
    setRemovingSignoff(true);
    try {
      const result = await submitSafely(() => removeJobSignoff(jobId), "We could not remove the sign-off. Please try again.");
      if (result.success) onRemoved();
      else onError(result.error);
    } finally {
      setRemovingSignoff(false);
      setConfirmingRemove(false);
    }
  };

  return (
    <div id={id} data-signed={signoff.id} className="mt-3 space-y-2 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 text-[13px]">
      <p className="font-medium text-[var(--ink)]">Signed by {signoff.signerName}, {formatInTimeZone(new Date(signoff.signedAt), signoff.hours.timeZone, "MMM d, h:mm a")}</p>
      <p className="flex items-start gap-1.5 text-[var(--sage)]">
        <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {HOURS_LOCKED_NOTE}
      </p>
      {blocked ? (
        <p className="text-[var(--sage)]">{blocked}</p>
      ) : confirmingRemove ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[var(--sage)]">{REMOVE_CONFIRM}</span>
          <button type="button" onClick={() => void removeSignoff()} disabled={removingSignoff} className={`${BUTTON} bg-red-600 text-white hover:bg-red-700`}>
            {removingSignoff ? "Removing..." : "Yes, remove"}
          </button>
          <button type="button" onClick={() => setConfirmingRemove(false)} disabled={removingSignoff} className={`${BUTTON} border border-[var(--banner-edge)] text-[var(--ink)] hover:bg-[var(--surface)]`}>
            Keep
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirmingRemove(true)} className="min-h-11 text-[13px] font-medium text-[var(--sage)] underline underline-offset-2 hover:text-[var(--ink)] sm:min-h-0">
          Remove sign-off
        </button>
      )}
    </div>
  );
}
