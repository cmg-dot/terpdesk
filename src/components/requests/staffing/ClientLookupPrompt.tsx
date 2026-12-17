"use client";

import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { fillClientFromPrevious, findPreviousClient } from "@/app/actions/clientLookup";
import type { PreviousClient } from "@/lib/clientLookup";

const dobLabel = (dob: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : dob;
};
const jobDay = (iso: string): string => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });
const same = (a: string, b: string): boolean => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

interface PromptProps {
  requestId: string;
  match: PreviousClient | null;
  /** What the job shows now. */
  clientName: string;
  clientDob: string;
  onFilled: (clientName: string, clientDob: string) => void;
}

/**
 * Staffing, under the client boxes: the same WA # as an earlier job, offered behind a button so nothing is overwritten by surprise. Hidden
 * when there is no earlier job or the job already shows the same client. AGENCY ONLY.
 */
export function ClientLookupPrompt({ requestId, match, clientName, clientDob, onFilled }: PromptProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!match || (same(clientName, match.name) && clientDob === match.dob)) return null;

  const fill = async () => {
    setBusy(true);
    setError(null);
    const result = await fillClientFromPrevious(requestId).catch(() => null);
    setBusy(false);
    if (result?.success) onFilled(result.clientName, result.clientDob);
    else setError(result?.error ?? "We could not fill the client's details. Please try again.");
  };

  return (
    <div data-client-lookup="" className="mb-6 rounded-2xl border border-gray-200 bg-[var(--tint)] px-5 py-3.5 text-sm text-[var(--ink)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2">
          <History className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Same WA # as a job on {jobDay(match.jobDate)}: <strong className="font-semibold">{match.name}</strong> · DOB {dobLabel(match.dob)}
          </span>
        </p>
        <button type="button" onClick={() => void fill()} disabled={busy} className="shrink-0 rounded-full bg-[var(--forest)] px-4 py-1.5 text-sm font-medium text-white hover:bg-[var(--forest-hover)] disabled:opacity-60">
          {busy ? "Filling…" : "Fill name and DOB"}
        </button>
      </div>
      {match.disagree && (
        <p role="status" className="mt-2 text-xs text-amber-900">Earlier jobs with this WA # show a different name or date of birth. Check before filling.</p>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}

/** Looks the WA # up whenever it changes (the server reads the job's saved WA #, never one from the browser). */
export function ClientLookup({ requestId, providerOne, clientName, clientDob, onFilled }: { requestId: string; providerOne: string } & Omit<PromptProps, "match" | "requestId">) {
  const [match, setMatch] = useState<PreviousClient | null>(null);
  useEffect(() => {
    let live = true;
    setMatch(null);
    if (!providerOne) return;
    findPreviousClient(requestId)
      .then((result) => { if (live && result.success) setMatch(result.match); })
      .catch(() => undefined);
    return () => { live = false; };
  }, [requestId, providerOne]);
  return <ClientLookupPrompt requestId={requestId} match={match} clientName={clientName} clientDob={clientDob} onFilled={onFilled} />;
}
