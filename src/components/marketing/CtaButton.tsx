"use client";

import type { ReactNode } from "react";
import { m } from "framer-motion";
import { SPRING } from "@/components/marketing/motionRules";

const BASE = "inline-flex min-h-11 items-center justify-center rounded-full px-6 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)] focus-visible:ring-offset-2";
const VARIANT = {
  primary: "bg-[var(--forest)] text-white shadow-[0_8px_24px_-12px_rgb(var(--forest-rgb)/0.6)] hover:bg-[var(--forest-hover)]",
  quiet: "border border-[var(--forest)] bg-white/60 text-[var(--forest)] hover:bg-[var(--tint)]",
  // On the dark closing band.
  ghost: "border border-white/70 text-white hover:bg-white/10 focus-visible:ring-white focus-visible:ring-offset-[var(--forest)]",
} as const;

/** A link that looks like a button, with a spring lift on hover and press (hover only fires for a real pointer). External addresses open normally. */
export function CtaButton({ href, variant = "primary", children }: { href: string; variant?: keyof typeof VARIANT; children: ReactNode }) {
  return (
    <m.a href={href} whileHover={{ y: -1 }} whileTap={{ scale: 0.98 }} transition={SPRING} className={`${BASE} ${VARIANT[variant]}`}>
      {children}
    </m.a>
  );
}
