"use client";

import { m } from "framer-motion";
import type { Feature } from "@/components/marketing/content";
import { SPRING } from "@/components/marketing/motionRules";

/**
 * One feature: a title, a sentence, a "Coming soon" chip when it is built but not yet on the live site, and an "Interpreter Pro" chip when
 * it is part of the paid plan (never a price). Lifts a little on hover.
 */
export function FeatureCard({ feature }: { feature: Feature }) {
  return (
    <m.article
      whileHover={{ y: -4 }}
      transition={SPRING}
      className="h-full rounded-2xl border border-[var(--banner-edge)] bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-shadow hover:shadow-[0_18px_40px_-24px_rgb(var(--forest-rgb)/0.5)]"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[17px] font-semibold tracking-tight text-[var(--ink)]">{feature.title}</h3>
        {feature.status === "soon" && <span className="shrink-0 rounded-full border border-[var(--mint-edge)] bg-[var(--mint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--mint-ink)]">Coming soon</span>}
        {feature.pro && <span data-pro-chip="" className="shrink-0 rounded-full border border-[var(--banner-edge)] bg-[var(--tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--forest)]">Interpreter Pro</span>}
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-[var(--tint-ink)]">{feature.body}</p>
    </m.article>
  );
}
