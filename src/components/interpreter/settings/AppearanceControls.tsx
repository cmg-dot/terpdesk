import { Check, Monitor, Moon, Sun } from "lucide-react";
import { INTERPRETER_ACCENT_OPTIONS, INTERPRETER_MODE_OPTIONS } from "@/lib/interpreterAppearance";
import type { InterpreterAppearance, InterpreterMode } from "@/lib/interpreterAppearance";

const MODE_ICON: Record<InterpreterMode, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };

interface Props {
  appearance: InterpreterAppearance;
  disabled: boolean;
  onChoose: (change: Partial<InterpreterAppearance>) => void;
}

/**
 * The Mode segmented control (Light, Dark, System) above the four accent swatches. Presentational: AppearancePicker supplies the
 * saved appearance and the save. Both groups are radio groups, so a screen reader hears which one is on.
 */
export function AppearanceControls({ appearance, disabled, onChoose }: Props) {
  const accent = INTERPRETER_ACCENT_OPTIONS.find((o) => o.id === appearance.accent) ?? INTERPRETER_ACCENT_OPTIONS[0];
  return (
    <>
      <h3 id="mode-label" className="text-[14px] font-medium text-[var(--ink)]">Mode</h3>
      <div role="radiogroup" aria-labelledby="mode-label" className="mt-3 grid grid-cols-3 gap-1 rounded-full border border-gray-200 bg-[var(--canvas)] p-1 sm:inline-grid sm:min-w-[360px]">
        {INTERPRETER_MODE_OPTIONS.map((option) => {
          const on = option.id === appearance.mode;
          const Icon = MODE_ICON[option.id];
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChoose({ mode: option.id })}
              className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-3 text-[14px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] disabled:cursor-wait ${on ? "bg-[var(--forest)] text-white" : "text-[var(--sage)] hover:text-[var(--ink)]"}`}
            >
              <Icon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
              {option.label}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[13px] text-[var(--sage)]">System matches your device, and switches when your device does.</p>

      <div className="mt-6 flex items-baseline justify-between gap-3 border-t border-gray-200 pt-5">
        <h3 id="accent-label" className="text-[14px] font-medium text-[var(--ink)]">Accent</h3>
        <span className="text-[13px] text-[var(--sage)]">{accent.label}</span>
      </div>
      <div role="radiogroup" aria-labelledby="accent-label" className="mt-4 grid grid-cols-4 gap-2 sm:flex sm:gap-6">
        {INTERPRETER_ACCENT_OPTIONS.map((option) => {
          const on = option.id === appearance.accent;
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={option.label}
              disabled={disabled}
              onClick={() => onChoose({ accent: option.id })}
              className="group flex flex-col items-center gap-2 rounded-xl py-1 focus-visible:outline-none disabled:cursor-wait"
            >
              <span
                className={`flex h-12 w-12 items-center justify-center rounded-full ring-offset-2 ring-offset-[var(--surface)] transition-shadow group-focus-visible:ring-2 group-focus-visible:ring-[var(--ink)] ${on ? "ring-2" : "group-hover:ring-2 group-hover:ring-gray-300"}`}
                style={{ backgroundColor: option.swatch, ...(on ? { ["--tw-ring-color" as string]: "var(--forest)" } : {}) }}
              >
                {on && <Check aria-hidden="true" className="h-5 w-5 text-white" strokeWidth={2.5} />}
              </span>
              <span className={`text-center text-[12px] leading-tight sm:text-[13px] ${on ? "font-medium text-[var(--ink)]" : "text-[var(--sage)]"}`}>{option.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}
