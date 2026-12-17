"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { removeClientBlock } from "@/app/actions/clientBlocks";
import { CLIENT_BLOCK_REASON_LABEL } from "@/lib/clientConflict";
import type { ClientBlockReason } from "@/lib/clientConflict";

interface Entry {
  id: string;
  /** The client's WA #, masked ("•••••6789WA"). */
  client: string;
  reason: ClientBlockReason | null;
  createdAt: string;
}

/**
 * The interpreter's profile (agency): the clients they must not be assigned to, by masked WA #, with Remove. Entries are added on a job's
 * Staffing panel, where the client is known. AGENCY ONLY.
 */
export function InterpreterClientConflicts({ entries }: { entries: Entry[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (id: string) => {
    setBusy(id);
    setError(null);
    const result = await removeClientBlock({ blockId: id }).catch(() => null);
    setBusy(null);
    if (result?.success) router.refresh();
    else setError(result?.error ?? "We could not remove that. Please try again.");
  };

  return (
    <section data-interpreter-client-conflicts="" className="rounded-2xl border border-gray-200 bg-white p-6">
      <h2 className="text-[16px] font-semibold text-[var(--ink)]">Client conflicts</h2>
      <p className="mt-1 text-[13px] text-[var(--sage)]">Clients this interpreter shouldn&apos;t be assigned to. Add them from a job&apos;s Staffing panel.</p>
      {entries.length === 0 ? (
        <p className="mt-3 text-[14px] text-gray-600">None.</p>
      ) : (
        <ul className="mt-3 divide-y divide-gray-100">
          {entries.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-[14px]">
              <span className="min-w-0 text-[var(--ink)]">
                <span className="font-medium tabular-nums">WA # {e.client}</span>
                {e.reason && <span className="text-[var(--sage)]"> · {CLIENT_BLOCK_REASON_LABEL[e.reason]}</span>}
              </span>
              <button type="button" disabled={busy === e.id} onClick={() => void remove(e.id)} className="shrink-0 text-xs font-medium text-[var(--forest)] underline underline-offset-2 disabled:opacity-60">
                {busy === e.id ? "Removing…" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </section>
  );
}
