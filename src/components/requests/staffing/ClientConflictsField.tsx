"use client";

import { useState } from "react";
import { addClientBlock, removeClientBlock } from "@/app/actions/clientBlocks";
import { SearchableSelect } from "@/components/ui/SearchableSelect";
import type { ClientBlock } from "@/lib/clientBlocks";
import { CLIENT_BLOCK_REASONS, CLIENT_BLOCK_REASON_LABEL } from "@/lib/clientConflict";
import type { ClientBlockReason } from "@/lib/clientConflict";

interface Props {
  requestId: string;
  /** The job has a saved WA # (the list belongs to that client). */
  hasWaNumber: boolean;
  blocks: ClientBlock[];
  roster: { id: string; name: string }[];
  /** Reload the list after a change. */
  onChanged: () => void;
}

/**
 * Staffing, next to the WA #: who must not be assigned to this client (warn-only everywhere an interpreter is picked). The reason is a
 * fixed choice, never free text. AGENCY ONLY.
 */
export function ClientConflictsField({ requestId, hasWaNumber, blocks, roster, onChanged }: Props) {
  const [interpreterId, setInterpreterId] = useState("");
  const [reason, setReason] = useState<ClientBlockReason>("conflict_of_interest");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameOf = (id: string) => roster.find((r) => r.id === id)?.name ?? "Interpreter not on the roster";
  const listed = new Set(blocks.map((b) => b.interpreterId));

  const run = async (work: () => Promise<{ success: boolean; error?: string }>) => {
    setBusy(true);
    setError(null);
    const result = await work().catch(() => null);
    setBusy(false);
    if (result?.success) {
      setInterpreterId("");
      onChanged();
    } else {
      setError(result?.error ?? "We could not save that. Please try again.");
    }
  };

  return (
    <section data-client-conflicts="" aria-labelledby={`client-conflicts-${requestId}`} className="mb-6 rounded-2xl border border-gray-200 px-5 py-4">
      <h3 id={`client-conflicts-${requestId}`} className="text-sm font-medium text-[var(--ink)]">
        Do not assign to this client <span className="font-normal text-[var(--sage)]">(agency only, by WA #)</span>
      </h3>
      {!hasWaNumber ? (
        <p className="mt-1 text-xs text-[var(--sage)]">Save the client&apos;s WA # above to keep a do-not-assign list for this client.</p>
      ) : (
        <>
          {blocks.length === 0 ? (
            <p className="mt-1 text-xs text-[var(--sage)]">Nobody is on this client&apos;s list.</p>
          ) : (
            <ul className="mt-2 divide-y divide-gray-100">
              {blocks.map((b) => (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    <span className="font-medium text-[var(--ink)]">{nameOf(b.interpreterId)}</span>
                    {b.reason && <span className="text-[var(--sage)]"> · {CLIENT_BLOCK_REASON_LABEL[b.reason]}</span>}
                  </span>
                  <button type="button" disabled={busy} onClick={() => void run(() => removeClientBlock({ blockId: b.id }))} className="shrink-0 text-xs font-medium text-[var(--forest)] underline underline-offset-2 disabled:opacity-60">
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <SearchableSelect
              label="Add an interpreter"
              placeholder="Search by name"
              emptyText="No interpreters match your search."
              value={interpreterId}
              onChange={setInterpreterId}
              options={roster.filter((r) => !listed.has(r.id)).map((r) => ({ id: r.id, label: r.name }))}
            />
            <label className="text-xs text-[var(--sage)]">
              Reason
              <select value={reason} onChange={(e) => setReason(e.target.value as ClientBlockReason)} className="mt-1 block w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-[var(--ink)]">
                {CLIENT_BLOCK_REASONS.map((r) => (
                  <option key={r} value={r}>{CLIENT_BLOCK_REASON_LABEL[r]}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={busy || !interpreterId}
              onClick={() => void run(() => addClientBlock({ requestId, interpreterId, reason }))}
              className="rounded-full bg-[var(--forest)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--forest-hover)] disabled:opacity-50"
            >
              {busy ? "Saving…" : "Add to list"}
            </button>
          </div>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </section>
  );
}
