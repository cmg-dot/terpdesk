"use client";

import { useEffect, useRef } from "react";
import { m, useReducedMotion } from "framer-motion";
import { SPRING, faqMotion } from "@/components/marketing/motionRules";

export const FAQ_CARD = "rounded-2xl border border-[var(--banner-edge)] bg-white p-5";
export const FAQ_CARD_OPEN = "shadow-[0_18px_40px_-28px_rgb(var(--forest-rgb)/0.5)]";

/**
 * One question after the page has hydrated: a button in a heading (aria-expanded, aria-controls) whose answer opens and closes by animating
 * its height and opacity, with the plus turning into a cross. Instant for reduced motion. Before hydration, and with scripts off, FaqItem
 * draws a native details element instead, so every answer can always be read.
 *
 * The answer stays in the page while closed (no AnimatePresence, which exists to remove a closing element): at no height, and marked
 * `hidden="until-found"` once it has closed, so a browser's find-in-page still searches it and opens it (the `beforematch` event), and crawlers
 * that read the rendered page still see it. React 18 can not pass that attribute value as a prop, so it is set on the element.
 */
export function FaqDisclosure({ id, q, a, open, onToggle }: { id: string; q: string; a: string; open: boolean; onToggle: () => void }) {
  const reduce = Boolean(useReducedMotion());
  const panel = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    if (open) el.removeAttribute("hidden");
    else if (reduce) el.setAttribute("hidden", "until-found");
  }, [open, reduce]);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    el.setAttribute("hidden", "until-found");
    const found = () => {
      if (!openRef.current) onToggle();
    };
    el.addEventListener("beforematch", found);
    return () => el.removeEventListener("beforematch", found);
    // The listener reads the latest `open` through a ref; onToggle is stable for the life of the item.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
      <m.div
        ref={panel}
        id={`${id}-panel`}
        role="region"
        aria-labelledby={`${id}-button`}
        initial={false}
        animate={open ? { height: "auto", opacity: 1 } : { height: 0, opacity: 0 }}
        transition={faqMotion(reduce)}
        onAnimationComplete={() => {
          if (!openRef.current) panel.current?.setAttribute("hidden", "until-found");
        }}
        className="overflow-hidden"
      >
        <p className="pt-3 text-[16px] leading-relaxed text-[var(--tint-ink)]">{a}</p>
      </m.div>
    </div>
  );
}
