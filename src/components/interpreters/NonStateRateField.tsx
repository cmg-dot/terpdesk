"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";
import { updateNonStateRate } from "@/app/actions/interpreterRates";
import { submitSafely } from "@/lib/submitSafely";

interface Props {
  interpreterId: string;
  name: string;
  /** The stored rate ("55.00"), "" when none. */
  initial: string;
}

const money = (value: string): string => (value === "" ? "Not set" : `$${Number(value).toFixed(2)}/hr`);

/**
 * The roster card's Non-state hourly rate, agency-only, with an inline edit. Saving writes only this rate (updateNonStateRate), so the
 * State and King County rates on the interpreter's page are never touched. Enter saves, Escape cancels.
 */
export function NonStateRateField({ interpreterId, name, initial }: Props) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = `non-state-rate-${interpreterId}`;

  const cancel = () => {
    setDraft(saved);
    setError(null);
    setEditing(false);
  };
  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const result = await submitSafely(() => updateNonStateRate({ interpreterId, nonStateRate: draft }), "We could not save the rate. Please try again.");
      if (!result.success) {
        setError(("fieldError" in result && result.fieldError) || result.error);
        return;
      }
      setSaved(result.nonStateRate);
      setDraft(result.nonStateRate);
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <p className="flex items-center gap-2 pt-0.5 text-[13px] text-gray-600">
        <span className="font-medium text-gray-700">Non-state rate:</span> <span>{money(saved)}</span>
        <button
          type="button"
          aria-label={`Edit non-state rate for ${name}`}
          onClick={() => setEditing(true)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </p>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          cancel();
        }
      }}
      className="flex flex-col gap-1 pt-1"
    >
      <div className="flex flex-wrap items-center gap-2 text-[13px]">
        <label htmlFor={inputId} className="font-medium text-gray-700">Non-state hourly rate</label>
        <span className="text-gray-500" aria-hidden="true">$</span>
        <input
          id={inputId}
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${inputId}-error` : undefined}
          placeholder="55.00"
          className="w-24 rounded-lg border border-gray-300 px-2 py-1 text-[13px] focus:border-[var(--forest)] focus:outline-none focus:ring-2 focus:ring-[var(--forest)]/30"
        />
        <button type="submit" disabled={saving} className="rounded-full bg-[var(--forest)] px-3 py-1 text-xs font-medium text-white hover:bg-[var(--forest-hover)] disabled:opacity-60">
          {saving ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={cancel} disabled={saving} className="rounded-full border border-gray-200 px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50">
          Cancel
        </button>
      </div>
      {error && <p id={`${inputId}-error`} role="alert" className="text-xs font-medium text-red-700">{error}</p>}
    </form>
  );
}
