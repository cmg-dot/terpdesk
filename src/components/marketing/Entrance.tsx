"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { m, useReducedMotion } from "framer-motion";
import { shouldHide } from "@/components/marketing/motionRules";
import { useArmed } from "@/components/marketing/useArmed";

const EASE = [0.22, 1, 0.36, 1] as const;
const STAGGER_S = 0.08;

/**
 * One step of the hero's staggered entrance: it rises and fades in `index` steps after the first. Like Reveal it is fully visible in the
 * server HTML and until the page has hydrated, and never moves for reduced motion. The headline is NOT wrapped in this (it is the first
 * thing painted and must never wait for a script).
 */
export function Entrance({ index, children, className }: { index: number; children: ReactNode; className?: string }) {
  const armed = useArmed();
  const reduce = Boolean(useReducedMotion());
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setEntered(true), 40);
    return () => window.clearTimeout(timer);
  }, [armed]);
  const hidden = shouldHide({ armed, inView: entered, reduce });
  return (
    <m.div
      initial={false}
      animate={hidden ? { opacity: 0, y: 16 } : { opacity: 1, y: 0 }}
      transition={hidden ? { duration: 0 } : { duration: 0.55, ease: EASE, delay: index * STAGGER_S }}
      className={className}
    >
      {children}
    </m.div>
  );
}
