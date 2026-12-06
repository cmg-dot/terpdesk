"use client";

import type { ReactNode } from "react";
import { LazyMotion, MotionConfig } from "framer-motion";

const loadFeatures = () => import("@/components/marketing/motionFeatures").then((m) => m.default);

/**
 * The one place the landing page's animation code is set up. Features load after first paint (the page is readable and styled before
 * they arrive), and `reducedMotion="user"` makes every transform and layout animation stand still for someone who asked for less.
 */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <LazyMotion features={loadFeatures} strict>
        {children}
      </LazyMotion>
    </MotionConfig>
  );
}
