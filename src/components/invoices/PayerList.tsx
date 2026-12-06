"use client";

import { useState } from "react";
import { archivePayer, deletePayer } from "@/app/actions/invoicePayers";
import { useProLocked } from "@/components/subscription/ProContext";
import { formatCents, formatRate } from "@/lib/billing/money";
import { TERMS_LABELS } from "@/lib/invoicing/limits";
import type { PayerView } from "@/lib/invoicing/types";

const BUTTON = "min-h-11 rounded-full border border-[var(--banner-edge)] bg-white px-4 text-[13px] font-medium transition-colors hover:bg-[var(--surface)] disabled:opacity-50 sm:min-h-9";

const summaryOf = (p: PayerView): string =>
  [
    `${formatCents(p.hourlyCents)} per hour`,
    p.minimumMinutes === 0 ? "no minimum" : `${p.minimumMinutes} min minimum`,
    p.roundingMinutes === 1 ? "billed to the minute" : `rounded up to ${p.roundingMinutes} min`,
    p.mileageRateTenths > 0 ? `${formatRate(p.mileageRateTenths / 10)} per mile` : "no mileage",
    TERMS_LABELS[p.terms],
  ].join(", ");

interface Props {
  payers: PayerView[];
  /** How many invoices each payer has: a payer with any can only be archived. */
  invoiceCounts: Record<string, number>;
  onEdit: (payer: PayerView) => void;
  onChanged: () => void;
}

/** The interpreter's payers and their rate cards, with Edit, Archive (two steps) and, for a payer never invoiced, Delete (two steps). */
export function PayerList({ payers, invoiceCounts, onEdit, onChanged }: Props) {
  const locked = useProLocked();
  const [confirming, setConfirming] = useState<{ id: string; what: "archive" | "delete" } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (id: string, what: "archive" | "delete"): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await (what === "archive" ? archivePayer(id) : deletePayer(id));
      if (result.success) onChanged();
      else setError(result.error);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
      setConfirming(null);
    }
  };

  if (payers.length === 0) return <p className="rounded-2xl border border-dashed border-[var(--banner-edge)] bg-white p-6 text-sm text-[var(--sage)]">No payers yet.</p>;
  return (
    <div className="space-y-2" data-payer-list="">
      <ul className="space-y-2" role="list">
        {payers.map((p) => {
          const asked = confirming?.id === p.id ? confirming.what : null;
          return (
            <li key={p.id} className="flex flex-col gap-3 rounded-2xl border border-[var(--banner-edge)] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="break-words text-[15px] font-semibold text-[var(--ink)]">{p.name}</p>
                <p className="text-[13px] text-[var(--sage)]">{summaryOf(p)}</p>
              </div>
              {!locked && (
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {asked ? (
                    <>
                      <span className="text-[13px] text-[var(--sage)]">{asked === "archive" ? "Archive this payer?" : "Delete this payer?"}</span>
                      <button type="button" disabled={busy} onClick={() => void run(p.id, asked)} className={`${BUTTON} bg-red-600 text-white hover:bg-red-700`}>{asked === "archive" ? "Yes, archive" : "Yes, delete"}</button>
                      <button type="button" onClick={() => setConfirming(null)} className={BUTTON}>Keep</button>
                    </>
                  ) : (
                    <>
                      <button type="button" onClick={() => onEdit(p)} className={BUTTON}>Edit</button>
                      <button type="button" onClick={() => setConfirming({ id: p.id, what: "archive" })} className={BUTTON}>Archive</button>
                      {(invoiceCounts[p.id] ?? 0) === 0 && <button type="button" onClick={() => setConfirming({ id: p.id, what: "delete" })} className={`${BUTTON} text-red-700`}>Delete</button>}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-[13px] text-red-800">{error}</p>}
    </div>
  );
}
