"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { TourCard } from "@/components/interpreter/tour/TourCard";
import { useInterpreterName } from "@/context/InterpreterNameContext";
import { useOnboardingTour } from "@/hooks/useOnboardingTour";
import { firstNameOf, tourSteps } from "@/lib/onboardingTour";
import type { TourContext, TourTarget } from "@/lib/onboardingTour";
import { placeTourCard } from "@/lib/tourPlacement";
import type { TargetRect } from "@/lib/tourPlacement";

/** Room around the spotlit element, the card's widest, and the page dimming (inline, so the dark scheme's colour remap leaves it be). */
const PAD = 6;
const CARD_MAX = 360;
const DIM = "rgba(15, 23, 42, 0.62)";

/** The visible element carrying this marker: the sidebar's on a wide screen, the bottom bar's on a phone. */
function findTarget(target: TourTarget | null): HTMLElement | null {
  if (!target) return null;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${target}"]`))) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return el;
  }
  return null;
}

const spotlightOf = (el: HTMLElement): TargetRect => {
  const r = el.getBoundingClientRect();
  return { top: r.top - PAD, left: r.left - PAD, width: r.width + 2 * PAD, height: r.height + 2 * PAD, right: r.right + PAD, bottom: r.bottom + PAD };
};

/** The onboarding tour on Home (lib/onboardingTour.ts): nothing at all until it opens. */
export function OnboardingTour() {
  const tour = useOnboardingTour();
  if (!tour.open) return null;
  return <TourOverlay index={tour.index} setIndex={tour.setIndex} context={tour.context} close={tour.close} />;
}

interface OverlayProps {
  index: number;
  setIndex: (index: number) => void;
  context: TourContext;
  close: () => void;
}

/** The dimmed page with a spotlight on the step's target, and the owl's card beside it. Escape closes; Tab stays inside the card. */
function TourOverlay({ index, setIndex, context, close }: OverlayProps) {
  const { name } = useInterpreterName();
  const steps = tourSteps({ firstName: firstNameOf(name), proNudge: context.proNudge });
  const step = steps[Math.min(index, steps.length - 1)];
  const reduce = Boolean(useReducedMotion());
  const ids = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const [rect, setRect] = useState<TargetRect | null>(null);
  // Null until the first measurement (before the first paint), so nothing ever slides in from a guessed position.
  const [view, setView] = useState<{ w: number; h: number; cardH: number } | null>(null);

  const measure = useCallback(() => {
    const el = findTarget(step.target);
    setRect(el ? spotlightOf(el) : null);
    setView({ w: document.documentElement.clientWidth, h: window.innerHeight, cardH: cardRef.current?.offsetHeight ?? 220 });
  }, [step.target]);

  // Bring the target into view (Your offers can be below the fold on a phone), then place everything.
  useLayoutEffect(() => {
    const el = findTarget(step.target);
    const r = el?.getBoundingClientRect();
    if (el && r && (r.top < 80 || r.bottom > window.innerHeight - 80)) el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    measure();
  }, [measure, reduce, step.target]);

  // Once the card exists, measure again before it is painted, so it is placed by its real height.
  const ready = view !== null;
  useLayoutEffect(() => {
    if (ready) measure();
  }, [ready, measure]);

  useEffect(() => {
    if (!ready) return;
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(later);
    observer.observe(document.body);
    if (cardRef.current) observer.observe(cardRef.current);
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
    };
  }, [measure, ready]);

  useEffect(() => {
    primaryRef.current?.focus({ preventScroll: true });
  }, [index, ready]);

  // Focus goes back where it was when the tour ends.
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    return () => before?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      const card = cardRef.current;
      if (e.key !== "Tab" || !card) return;
      const items = Array.from(card.querySelectorAll<HTMLElement>("button, a[href]"));
      if (items.length === 0) return;
      const inside = card.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === items[0])) {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === items[items.length - 1])) {
        e.preventDefault();
        items[0].focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);

  if (!view) return <div className="fixed inset-0 z-[90]" aria-hidden="true" />;
  const cardW = Math.min(CARD_MAX, view.w - 32);
  const at = placeTourCard(rect, { w: view.w, h: view.h }, { w: cardW, h: view.cardH });
  // With no target (the welcome) the spotlight is a hole of no size in the middle, so the dimming covers everything and the next
  // step's spotlight grows out of it instead of appearing.
  const hole = rect ?? { top: view.h / 2, left: view.w / 2, width: 0, height: 0 };
  const move = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 260, damping: 30, mass: 0.9 };

  return (
    <motion.div
      className="fixed inset-0 z-[90]"
      data-onboarding-tour={step.id}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: reduce ? 0 : 0.2 }}
    >
      {/* Clicks on the page wait until the tour is closed. */}
      <div aria-hidden="true" className="absolute inset-0" />
      <motion.div
        aria-hidden="true"
        data-tour-spotlight={step.target ?? ""}
        className="pointer-events-none absolute rounded-2xl"
        style={{ boxShadow: `0 0 0 9999px ${DIM}` }}
        initial={{ top: hole.top, left: hole.left, width: hole.width, height: hole.height }}
        animate={{ top: hole.top, left: hole.left, width: hole.width, height: hole.height }}
        transition={move}
      >
        <motion.div
          className="absolute inset-0 rounded-2xl"
          style={{ boxShadow: "0 0 0 2px #ffffff" }}
          initial={{ opacity: rect ? 1 : 0 }}
          animate={{ opacity: rect ? 1 : 0 }}
          transition={{ duration: reduce ? 0 : 0.2 }}
        />
      </motion.div>
      <motion.div
        ref={cardRef}
        data-tour-card-frame=""
        className="absolute left-0 top-0"
        style={{ width: cardW }}
        initial={reduce ? { opacity: 0, x: at.left, y: at.top } : { opacity: 0, scale: 0.94, x: at.left, y: at.top + 8 }}
        animate={{ opacity: 1, scale: 1, x: at.left, y: at.top }}
        transition={move}
      >
        <TourCard
          step={step}
          index={index}
          total={steps.length}
          titleId={`${ids}-title`}
          bodyId={`${ids}-body`}
          primaryRef={primaryRef}
          onBack={() => setIndex(Math.max(0, index - 1))}
          onNext={() => setIndex(Math.min(steps.length - 1, index + 1))}
          onClose={close}
        />
      </motion.div>
    </motion.div>
  );
}
