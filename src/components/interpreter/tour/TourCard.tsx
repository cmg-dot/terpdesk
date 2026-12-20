"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Ref } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { TerpMascot } from "@/components/auth/TerpMascot";
import type { TourStep } from "@/lib/onboardingTour";
import { OWL_OVERHANG } from "@/lib/tourPlacement";

interface TourCardProps {
  step: TourStep;
  index: number;
  total: number;
  titleId: string;
  bodyId: string;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
  /** The Next / Done button, focused on each step. */
  primaryRef?: Ref<HTMLButtonElement>;
}

/** The owl's box (the sign-in owl's 200 x 220 drawing, scaled down). It overlaps the card's top-left corner by the difference. */
const OWL_W = 76;
const OWL_H = 84;
const TEXT_FADE = 0.14;
const SIZE_SPRING = { type: "spring" as const, stiffness: 380, damping: 36 };

/**
 * One stop of the onboarding tour, as a speech bubble (the sign-in owl's bubble, MascotSpeechBubble, grown up): the animated owl
 * perched on its top-left corner in the step's pose, progress dots, the words, and Skip / Back / Next (Done on the last). The card
 * stays mounted for the whole tour: only the words crossfade, and its height follows them smoothly. The owl is decorative; the dialog
 * is named by its title, and "Step N of M" says in words what the dots show.
 */
export function TourCard({ step, index, total, titleId, bodyId, onBack, onNext, onClose, primaryRef }: TourCardProps) {
  const last = index === total - 1;
  const reduce = Boolean(useReducedMotion());
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | "auto">("auto");

  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-tour-card={step.id}
      className="relative rounded-[22px] border border-gray-200 bg-white px-4 pb-4 pt-3 text-left text-[var(--ink)] shadow-[0_18px_40px_-18px_rgba(11,59,50,0.55),0_2px_8px_-3px_rgba(15,23,42,0.18)]"
    >
      <motion.div
        aria-hidden="true"
        data-tour-owl=""
        className="pointer-events-none absolute z-10"
        style={{ left: -OWL_OVERHANG.left, top: -OWL_OVERHANG.top, width: OWL_W, height: OWL_H }}
        animate={reduce ? undefined : { y: [0, -3, 0] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
      >
        <TerpMascot mood={step.mood} className="h-full w-full" />
      </motion.div>

      <div className="flex min-h-[28px] items-center gap-3" style={{ paddingLeft: OWL_W - OWL_OVERHANG.left }}>
        <div data-tour-dots="" aria-hidden="true" className="flex items-center gap-1.5">
          {Array.from({ length: total }, (_, i) => (
            <motion.span
              key={i}
              data-tour-dot={i === index ? "current" : i < index ? "done" : "todo"}
              className={`block h-1.5 rounded-full ${i <= index ? "bg-[var(--forest)]" : "bg-gray-300"}`}
              initial={false}
              animate={{ width: i === index ? 18 : 6 }}
              transition={reduce ? { duration: 0 } : SIZE_SPRING}
            />
          ))}
        </div>
        <p className="text-[12px] font-medium text-gray-600">
          Step {index + 1} of {total}
        </p>
        <button
          type="button"
          aria-label="Close tour"
          onClick={onClose}
          className="-mr-1 ml-auto rounded-full p-1.5 text-gray-600 transition-colors hover:bg-gray-100 hover:text-[var(--ink)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <motion.div className="-mx-1 overflow-hidden px-1" initial={false} animate={{ height }} transition={reduce ? { duration: 0 } : SIZE_SPRING}>
        <div ref={contentRef} className="pb-1 pt-2.5">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step.id}
              initial={{ opacity: 0, y: reduce ? 0 : 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: reduce ? 0 : -4 }}
              transition={{ duration: reduce ? 0 : TEXT_FADE, ease: "easeOut" }}
            >
              <h2 id={titleId} className="text-[17px] font-semibold leading-snug tracking-[-0.01em] text-[var(--ink)]">
                {step.title}
              </h2>
              <p id={bodyId} className="mt-1.5 text-[14px] leading-relaxed text-[var(--ink)]">
                {step.body}
              </p>
              {step.pro && (
                <p className="mt-3 rounded-xl bg-[var(--tint)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--tint-ink)]">
                  {step.pro.text}{" "}
                  <Link href={step.pro.href} className="font-semibold underline underline-offset-4">
                    {step.pro.label}
                  </Link>
                </p>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        {last ? (
          <span />
        ) : (
          <button type="button" onClick={onClose} className="rounded-full px-2 py-1.5 text-[13px] font-medium text-gray-600 hover:text-[var(--ink)] hover:underline">
            Skip tour
          </button>
        )}
        <div className="flex items-center gap-2">
          {index > 0 && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-full border border-gray-200 bg-white px-4 py-2 text-[13px] font-medium text-[var(--ink)] transition-colors hover:bg-gray-100"
            >
              Back
            </button>
          )}
          <button
            ref={primaryRef}
            type="button"
            onClick={last ? onClose : onNext}
            className="min-w-[76px] rounded-full bg-[var(--forest)] px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[var(--forest-hover)]"
          >
            {last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
