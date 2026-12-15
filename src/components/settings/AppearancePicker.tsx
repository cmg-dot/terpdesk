"use client";

import { setAgencyAppearance } from "@/app/actions/setAgencyAppearance";
import { setInterpreterAppearance } from "@/app/actions/setInterpreterAppearance";
import { AppearanceControls } from "@/components/settings/AppearanceControls";
import { StatusText } from "@/components/settings/SettingsMotion";
import { useAppearance } from "@/hooks/useAppearance";
import { AGENCY_ACCENT_OPTIONS, INTERPRETER_ACCENT_OPTIONS } from "@/lib/appearance";
import type { Appearance } from "@/lib/appearance";

const ROLE = {
  interpreter: { accents: INTERPRETER_ACCENT_OPTIONS, save: setInterpreterAppearance },
  agency: { accents: AGENCY_ACCENT_OPTIONS, save: setAgencyAppearance },
} as const;

/**
 * Appearance on both Settings pages: Light, Dark or System, and one of the role's accents. `saved` is read on the server, as the page
 * is painted. A choice repaints the workspace at once (the sample below shows it), saves it to the login and refreshes the session, so
 * the next page load is painted with it: no flash.
 */
export function AppearancePicker({ role, saved }: { role: keyof typeof ROLE; saved: Appearance }) {
  const { accents, save } = ROLE[role];
  const { appearance, saving, error, choose } = useAppearance(saved, save);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <AppearanceControls accents={accents} appearance={appearance} disabled={saving} onChoose={(change) => void choose(change)} />

      <div aria-hidden="true" className="mt-5 flex flex-wrap items-center gap-3 rounded-xl bg-[var(--canvas)] p-3 transition-colors duration-300">
        <span className="rounded-full bg-[var(--forest)] px-4 py-1.5 text-[13px] font-medium text-white transition-colors duration-300">{role === "agency" ? "Send offer" : "Accept offer"}</span>
        <span className="rounded-full bg-[var(--tint)] px-3 py-1 text-[12px] font-medium text-[var(--tint-ink)] transition-colors duration-300">Booked</span>
        <span className="text-[13px] font-medium text-[var(--accent-text)] underline underline-offset-2">View job</span>
      </div>

      <StatusText className="mt-4" tone={error ? "error" : "quiet"} message={error ?? (saving ? "Saving…" : "Saved to your account, so it follows you on every device.")} />
    </div>
  );
}
