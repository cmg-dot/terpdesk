"use client";

import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { SPRING, faqMotion } from "@/components/marketing/motionRules";

export const FAQ_CARD = "rounded-2xl border border-[var(--banner-edge)] bg-white p-5";
export const FAQ_CARD_OPEN = "shadow-[0_18px_40px_-28px_rgb(var(--forest-rgb)/0.5)]";

/**
 * One question after the page has hydrated: a button in a heading (aria-expanded, aria-controls) whose answer opens and closes by animating
 * its height and opacity, with the plus turning into a cross. Instant for reduced motion. Before hydration, and with scripts off, FaqItem
 * draws a native details element instead, so every answer can always be read.
 */
export function FaqDisclosure({ id, q, a, open, onToggle }: { id: string; q: string; a: string; open: boolean; onToggle: () => void }) {
  const reduce = Boolean(useReducedMotion());
  return (
    <div className={`${FAQ_CARD} ${open ? FAQ_CARD_OPEN : ""}`}>
      <h3>
        <button
          type="button"
          id={`${id}-button`}
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={onToggle}
          className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-4 text-left text-[17px] font-semibold text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]"
        >
          {q}
          <m.span data-faq-icon="" aria-hidden="true" initial={false} animate={{ rotate: open ? 45 : 0 }} transition={reduce ? { duration: 0 } : SPRING} className="inline-block text-[22px] font-normal text-[var(--forest)]">
            +
          </m.span>
        </button>
      </h3>
      <AnimatePresence initial={false}>
        {open && (
          <m.div
            key="panel"
            id={`${id}-panel`}
            role="region"
            aria-labelledby={`${id}-button`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={faqMotion(reduce)}
            className="overflow-hidden"
          >
            <p className="pt-3 text-[16px] leading-relaxed text-[var(--tint-ink)]">{a}</p>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}
