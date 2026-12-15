"use client";

import { AppearanceControls } from "@/components/interpreter/settings/AppearanceControls";
import { useInterpreterAppearance } from "@/hooks/useInterpreterAppearance";
import type { InterpreterAppearance } from "@/lib/interpreterAppearance";

/**
 * Appearance on /interpreter-settings: Light, Dark or System, and one of four accents. `saved` is read on the server, as the page is
 * painted. A choice repaints the workspace at once (the sample below shows it), saves it to the login and refreshes the session, so
 * the next page load is painted with it: no flash.
 */
export function AppearancePicker({ saved }: { saved: InterpreterAppearance }) {
  const { appearance, saving, error, choose } = useInterpreterAppearance(saved);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <AppearanceControls appearance={appearance} disabled={saving} onChoose={(change) => void choose(change)} />

      <div aria-hidden="true" className="mt-5 flex flex-wrap items-center gap-3 rounded-xl bg-[var(--canvas)] p-3">
        <span className="rounded-full bg-[var(--forest)] px-4 py-1.5 text-[13px] font-medium text-white">Accept offer</span>
        <span className="rounded-full bg-[var(--tint)] px-3 py-1 text-[12px] font-medium text-[var(--tint-ink)]">Booked</span>
        <span className="text-[13px] font-medium text-[var(--accent-text)] underline underline-offset-2">View job</span>
      </div>

      <p role="status" aria-live="polite" className={`mt-4 min-h-[20px] text-[13px] ${error ? "text-red-700" : "text-[var(--sage)]"}`}>
        {error ?? (saving ? "Saving…" : "Saved to your account, so it follows you on every device.")}
      </p>
    </div>
  );
}
