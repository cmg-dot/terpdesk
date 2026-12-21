"use client";

import { useEffect, useId, useState } from "react";
import { getCancelledJobBilling, setCancelledJobBilling } from "@/app/actions/cancelledJobBilling";
import type { CancellationBillingState } from "@/lib/interpreterCancellation";

type Choice = "auto" | "billable" | "not_billable";

const CHOICES: { value: Choice; label: string }[] = [
  { value: "auto", label: "Automatic" },
  { value: "billable", label: "Billable" },
  { value: "not_billable", label: "Not billable" },
];

const verdictWord = (billable: boolean): string => (billable ? "billable" : "not billable");
const noticeText = (notice: string | null): string => (notice === null ? "the times could not be read" : notice === "no notice" ? "no notice" : `${notice} of notice`);

/** "Automatic: 1 business day of notice, so billable." or "Set by staff. The notice rule alone says not billable (at least 2 business days of notice)." */
export function cancelledBillingSummary(billing: CancellationBillingState): string {
  return billing.source === "auto"
    ? `Automatic: ${noticeText(billing.notice)}, so ${verdictWord(billing.billable)}.`
    : `Set by staff. The notice rule alone says ${verdictWord(billing.ruleBillable)} (${noticeText(billing.notice)}).`;
}

/**
 * On a cancelled job (not a void or a return), staff only: whether the cancellation is billable, whether that is the automatic notice rule
 * (less than 2 business days, Monday to Friday 8 to 5 Pacific, holidays excluded) or staff's own choice, and the switch to change it
 * (actions/cancelledJobBilling.ts). Shows nothing until the answer arrives, and nothing for a job it does not apply to.
 */
export function CancelledBillingSwitch({ requestId }: { requestId: string }) {
  const labelId = useId();
  const [billing, setBilling] = useState<CancellationBillingState | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getCancelledJobBilling(requestId)
      .then((answer) => live && setBilling(answer))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [requestId]);

  if (!billing) return null;
  const current: Choice = billing.source === "auto" ? "auto" : billing.billable ? "billable" : "not_billable";

  const choose = async (value: Choice) => {
    if (pending || value === current) return;
    setPending(true);
    setError(null);
    const result = await setCancelledJobBilling({ requestId, value }).catch(() => null);
    setPending(false);
    if (result?.success) setBilling(result.billing);
    else setError(result?.error ?? "We could not save that. Please try again.");
  };

  return (
    <div data-cancelled-billing="" data-source={billing.source} className="rounded-2xl border border-gray-200 bg-white px-6 py-4 text-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p id={labelId} className="flex flex-wrap items-center gap-2 font-semibold text-[var(--ink)]">
            Cancellation billing
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${billing.billable ? "bg-amber-100 text-amber-900" : "bg-gray-100 text-gray-700"}`}>{billing.billable ? "Billable" : "Not billable"}</span>
          </p>
          <p className="mt-1 text-[var(--sage)]" aria-live="polite">
            {cancelledBillingSummary(billing)}
          </p>
        </div>
        <div role="radiogroup" aria-labelledby={labelId} aria-busy={pending} className="grid shrink-0 grid-cols-3 gap-1 rounded-full border border-gray-200 bg-gray-50 p-1">
          {CHOICES.map((choice) => {
            const on = choice.value === current;
            return (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={pending}
                onClick={() => void choose(choice.value)}
                className={`min-h-9 whitespace-nowrap rounded-full px-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] disabled:cursor-wait ${on ? "bg-[var(--forest)] text-white" : "text-gray-600 hover:text-[var(--ink)]"}`}
              >
                {choice.label}
              </button>
            );
          })}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
