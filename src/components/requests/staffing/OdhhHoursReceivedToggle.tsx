"use client";

import { useState } from "react";
import { setOdhhHoursReceived } from "@/app/actions/odhhHoursReceived";

/**
 * Staffing on a booked state job: "State hours received". The fallback for when the state's hours report never reached terpDESK; while it
 * is on, the interpreter's post-job "submit your ODHH hours" email is not sent (api/cron/odhh-reminders).
 */
export function OdhhHoursReceivedToggle({ requestId, received, onSaved }: { requestId: string; received: boolean; onSaved: (received: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `hours-received-${requestId}`;

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const result = await setOdhhHoursReceived({ requestId, received: !received }).catch(() => null);
    if (result?.success) onSaved(result.received);
    else setError(result?.error ?? "We could not save that. Please try again.");
    setBusy(false);
  };

  return (
    <div data-hours-received="" className="mb-6 flex items-start justify-between gap-4 rounded-2xl border border-gray-200 px-5 py-3.5">
      <div className="min-w-0">
        <p id={id} className="text-sm font-medium text-[var(--ink)]">State hours received</p>
        <p className="text-xs text-[var(--sage)]">
          {received ? "The interpreter won't get the \"submit your ODHH hours\" email for this job." : "Turn on once the state has the hours, so the interpreter isn't reminded."}
        </p>
        {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={received}
        aria-labelledby={id}
        disabled={busy}
        onClick={() => void toggle()}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${received ? "bg-[var(--forest)]" : "bg-gray-300"}`}
      >
        <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform motion-reduce:transition-none ${received ? "translate-x-[22px]" : "translate-x-0.5"}`} />
      </button>
    </div>
  );
}
