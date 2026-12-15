"use client";

import { useId } from "react";
import { LayoutGroup, motion } from "framer-motion";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { MODE_OPTIONS } from "@/lib/appearance";
import type { AccentOption, Appearance, Mode } from "@/lib/appearance";

const MODE_ICON: Record<Mode, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };
/** A crisp spring for the moving pill and ring: settles in about a quarter second with no wobble. */
const SPRING = { type: "spring", stiffness: 520, damping: 40, mass: 0.8 } as const;

interface Props {
  accents: readonly AccentOption[];
  appearance: Appearance;
  disabled: boolean;
  onChoose: (change: Partial<Appearance>) => void;
}

/**
 * The Mode segmented control (Light, Dark, System) above the accent swatches, shared by both Settings pages (each role passes its own
 * accents). The selected pill and the swatch ring are each one shared-layout element that springs to the new choice. Both groups are
 * radio groups, so a screen reader hears which one is on. Presentational: AppearancePicker supplies the saved value and the save.
 */
export function AppearanceControls({ accents, appearance, disabled, onChoose }: Props) {
  const group = useId();
  const accent = accents.find((o) => o.id === appearance.accent) ?? accents[0];
  return (
    <LayoutGroup id={group}>
      <h3 id="mode-label" className="text-[14px] font-medium text-[var(--ink)]">Mode</h3>
      <div role="radiogroup" aria-labelledby="mode-label" className="mt-3 grid grid-cols-3 gap-1 rounded-full border border-gray-200 bg-[var(--canvas)] p-1 sm:inline-grid sm:min-w-[360px]">
        {MODE_OPTIONS.map((option) => {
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
              className={`relative inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-3 text-[14px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] disabled:cursor-wait ${on ? "text-white" : "text-[var(--sage)] hover:text-[var(--ink)]"}`}
            >
              {on && <motion.span data-mode-pill="" layoutId="mode-pill" transition={SPRING} aria-hidden="true" className="absolute inset-0 rounded-full bg-[var(--forest)]" />}
              <Icon aria-hidden="true" className="relative h-4 w-4" strokeWidth={1.75} />
              <span className="relative">{option.label}</span>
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
        {accents.map((option) => {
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
              <span className="relative flex h-12 w-12 items-center justify-center">
                {on && <motion.span data-accent-ring="" layoutId="accent-ring" transition={SPRING} aria-hidden="true" className="absolute -inset-[5px] rounded-full border-2 border-[var(--forest)]" />}
                <motion.span
                  className="flex h-12 w-12 items-center justify-center rounded-full ring-offset-2 ring-offset-[var(--surface)] group-hover:ring-2 group-hover:ring-gray-300 group-focus-visible:ring-2 group-focus-visible:ring-[var(--ink)]"
                  style={{ backgroundColor: option.swatch }}
                  whileTap={{ scale: 0.92 }}
                  transition={SPRING}
                >
                  {on && <Check aria-hidden="true" className="h-5 w-5 text-white" strokeWidth={2.5} />}
                </motion.span>
              </span>
              <span className={`max-w-[84px] text-center text-[12px] leading-tight sm:text-[13px] ${on ? "font-medium text-[var(--ink)]" : "text-[var(--sage)]"}`}>{option.label}</span>
            </button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}
