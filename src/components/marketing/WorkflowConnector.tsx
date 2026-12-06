"use client";

import { useRef, useState } from "react";
import { m, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";
import type { Step } from "@/components/marketing/content";
import { useArmed } from "@/components/marketing/useArmed";
import { litSteps } from "@/components/marketing/workflow";

/**
 * A workflow's steps joined by a line that draws as the visitor scrolls through them; each step's node lights as the line reaches it. The
 * line runs down the side on a phone and across the top from the `md` breakpoint. Before the page is ready, and for reduced motion, the line
 * is fully drawn and every step is lit, so nothing is half-finished on the server or for anyone who asked for less motion.
 */
export function WorkflowConnector({ steps }: { steps: Step[] }) {
  const ref = useRef<HTMLOListElement>(null);
  const armed = useArmed();
  const reduce = Boolean(useReducedMotion());
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.85", "end 0.55"] });
  const [scrolled, setScrolled] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => setScrolled(litSteps(v, steps.length)));
  const live = armed && !reduce;
  const lit = live ? scrolled : steps.length;
  const draw = live ? scrollYProgress : 1;
  const inset = 50 / steps.length;

  return (
    <ol ref={ref} className="relative grid gap-8 pl-14 md:grid-cols-4 md:gap-6 md:pl-0 md:pt-16" data-workflow="">
      <svg aria-hidden="true" className="absolute left-[19px] top-5 h-[calc(100%-2.5rem)] w-1 md:hidden" viewBox="0 0 2 100" preserveAspectRatio="none">
        <line x1="1" y1="0" x2="1" y2="100" stroke="rgb(var(--mint-edge-rgb))" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <m.line x1="1" y1="0" x2="1" y2="100" stroke="var(--forest)" strokeWidth="2" vectorEffect="non-scaling-stroke" style={{ pathLength: draw }} />
      </svg>
      <svg aria-hidden="true" className="absolute left-0 top-5 hidden h-1 w-full md:block" viewBox="0 0 100 2" preserveAspectRatio="none">
        <line x1={inset} y1="1" x2={100 - inset} y2="1" stroke="rgb(var(--mint-edge-rgb))" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <m.line x1={inset} y1="1" x2={100 - inset} y2="1" stroke="var(--forest)" strokeWidth="2" vectorEffect="non-scaling-stroke" style={{ pathLength: draw }} />
      </svg>
      {steps.map((step, i) => (
        <li key={step.title} className="relative md:text-center">
          <span
            aria-hidden="true"
            data-lit={i < lit ? "true" : "false"}
            className={`absolute -left-14 top-0 flex h-10 w-10 items-center justify-center rounded-full border-2 text-[15px] font-semibold transition-colors duration-300 motion-reduce:transition-none md:-top-16 md:left-1/2 md:-translate-x-1/2 ${
              i < lit ? "border-[var(--forest)] bg-[var(--forest)] text-white" : "border-[var(--mint-edge)] bg-white text-[var(--forest)]"
            }`}
          >
            {i + 1}
          </span>
          <h3 className="text-[17px] font-semibold tracking-tight text-[var(--ink)]">{step.title}</h3>
          <p className="mt-1.5 text-[15px] leading-relaxed text-[var(--tint-ink)]">{step.body}</p>
        </li>
      ))}
    </ol>
  );
}
