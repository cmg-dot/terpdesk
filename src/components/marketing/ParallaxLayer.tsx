"use client";

import { createContext, useContext, useRef } from "react";
import type { CSSProperties, ReactNode } from "react";
import { m, useMotionValue, useReducedMotion, useScroll, useTransform } from "framer-motion";
import type { MotionValue } from "framer-motion";
import { parallaxRange } from "@/components/marketing/parallax";
import type { Layer } from "@/components/marketing/parallax";
import { useWide } from "@/components/marketing/useWide";

const Progress = createContext<MotionValue<number> | null>(null);

/**
 * The hero stage's frame: it watches how far the stage has scrolled through the screen and shares that with every ParallaxLayer inside it.
 * The stage's contents (the drawn devices) are server markup passed in as children, so they add no script of their own.
 */
export function ParallaxStage({ children, className, label }: { children: ReactNode; className?: string; label: string }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  return (
    <figure ref={ref} aria-label={label} className={className}>
      <Progress.Provider value={scrollYProgress}>{children}</Progress.Provider>
    </figure>
  );
}

/** One layer of the stage: it drifts up or down at its own speed (parallax.ts), and stays put on a phone or for reduced motion. */
export function ParallaxLayer({ layer, children, className, style, slot }: { layer: Layer; children: ReactNode; className?: string; style?: CSSProperties; slot?: string }) {
  const progress = useContext(Progress);
  const reduce = Boolean(useReducedMotion());
  // The layers only overlap (and so only drift) from 1280px, where the stage lays the devices out side by side.
  const wide = useWide(1280);
  const [from, to] = parallaxRange(layer, reduce, wide);
  const none = useMotionValue(0);
  const y = useTransform(progress ?? none, [0, 1], [from, to]);
  return <m.div data-slot={slot} style={{ ...style, y }} className={className}>{children}</m.div>;
}
