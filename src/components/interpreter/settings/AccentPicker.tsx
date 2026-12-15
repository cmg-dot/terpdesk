"use client";

import { Check } from "lucide-react";
import { setInterpreterTheme } from "@/app/actions/setInterpreterTheme";
import { useThemeChoice } from "@/hooks/useThemeChoice";
import { INTERPRETER_ACCENT_OPTIONS } from "@/lib/theme";

/**
 * Appearance on /interpreter-settings: four brand accents. Choosing one repaints the workspace at once (the sample below shows it),
 * saves it to the login and refreshes the session, so the next page load is painted with it on the server: no flash.
 */
export function AccentPicker() {
  const { selected, saving, error, choose } = useThemeChoice(setInterpreterTheme);
  const current = INTERPRETER_ACCENT_OPTIONS.find((o) => o.id === selected) ?? INTERPRETER_ACCENT_OPTIONS[0];

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id="accent-label" className="text-[14px] font-medium text-[var(--ink)]">Accent</h3>
        <span className="text-[13px] text-[var(--sage)]">{current.label}</span>
      </div>
      <div role="radiogroup" aria-labelledby="accent-label" className="mt-4 grid grid-cols-4 gap-2 sm:flex sm:gap-6">
        {INTERPRETER_ACCENT_OPTIONS.map((option) => {
          const on = option.id === selected;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={option.label}
              disabled={saving}
              onClick={() => void choose(option.id)}
              className="group flex flex-col items-center gap-2 rounded-xl py-1 focus-visible:outline-none disabled:cursor-wait"
            >
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-full ring-offset-2 ring-offset-white transition-shadow group-focus-visible:ring-2 group-focus-visible:ring-[var(--ink)] ${on ? "ring-2" : "group-hover:ring-2 group-hover:ring-gray-300"}`}
                style={{ backgroundColor: option.swatch, ...(on ? { ["--tw-ring-color" as string]: option.swatch } : {}) }}
              >
                {on && <Check aria-hidden="true" className="h-5 w-5 text-white" strokeWidth={2.5} />}
              </span>
              <span className={`text-center text-[12px] leading-tight sm:text-[13px] ${on ? "font-medium text-[var(--ink)]" : "text-[var(--sage)]"}`}>{option.label}</span>
            </button>
          );
        })}
      </div>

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
