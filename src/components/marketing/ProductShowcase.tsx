"use client";

import { useRef } from "react";
import Image from "next/image";
import { m, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ASSETS } from "@/components/marketing/assets";
import { BADGES } from "@/components/marketing/content";
import { FloatingBadge } from "@/components/marketing/FloatingBadge";
import { parallaxRange } from "@/components/marketing/parallax";
import type { Layer } from "@/components/marketing/parallax";
import { OfferPreview, RequestsPreview } from "@/components/marketing/PreviewCards";
import { useWide } from "@/components/marketing/useWide";

/** One layer's vertical offset, driven by how far the showcase has scrolled through the screen. */
function useLayerY(layer: Layer, progress: ReturnType<typeof useScroll>["scrollYProgress"]) {
  const reduce = Boolean(useReducedMotion());
  const wide = useWide();
  const [from, to] = parallaxRange(layer, reduce, wide);
  return useTransform(progress, [0, 1], [from, to]);
}

/**
 * The hero's product picture, in three layers of depth: a real screenshot of the agency Interpreters page (demo data, names invented) at the
 * back, a drawing of the Requests board in the middle, and an interpreter's offer card in front, with three floating facts. The layers move
 * at different speeds as the page scrolls (wide screens, motion allowed). Everything but the screenshot is decorative and hidden from
 * screen readers; the figure's caption says what it is.
 */
export function ProductShowcase() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const back = useLayerY("back", scrollYProgress);
  const main = useLayerY("main", scrollYProgress);
  const badge = useLayerY("badge", scrollYProgress);
  const shot = ASSETS.roster;

  return (
    <figure ref={ref} className="relative mx-auto mt-14 h-[600px] w-full max-w-[1000px] sm:h-[640px]" aria-label="Illustration of terpDESK">
      <m.div style={{ y: back }} className="absolute right-0 top-0 w-[78%] overflow-hidden rounded-2xl border border-[var(--banner-edge)] bg-white shadow-[0_30px_70px_-34px_rgb(var(--forest-rgb)/0.5)]">
        <div aria-hidden="true" className="flex items-center gap-1.5 border-b border-[var(--banner-edge)] bg-[#F3F2EE] px-3 py-2">
          <span className="h-2.5 w-2.5 rounded-full bg-[#D9D5CA]" /><span className="h-2.5 w-2.5 rounded-full bg-[#D9D5CA]" /><span className="h-2.5 w-2.5 rounded-full bg-[#D9D5CA]" />
        </div>
        <Image src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} priority sizes="(min-width: 1024px) 780px, 90vw" className="h-auto w-full" />
      </m.div>
      <m.div style={{ y: main }} className="absolute left-0 top-16 w-[86%] sm:top-20 sm:w-[64%]">
        <RequestsPreview />
      </m.div>
      <m.div style={{ y: badge }} className="absolute bottom-6 right-0 w-[64%] sm:bottom-10 sm:right-2 sm:w-[44%]">
        <OfferPreview />
      </m.div>
      <m.div style={{ y: badge }} className="absolute left-2 top-2"><FloatingBadge text={BADGES[0].text} /></m.div>
      <m.div style={{ y: badge }} className="absolute right-3 top-[44%] hidden sm:block"><FloatingBadge text={BADGES[1].text} /></m.div>
      <m.div style={{ y: badge }} className="absolute bottom-2 left-4"><FloatingBadge text={BADGES[2].text} /></m.div>
      <figcaption className="sr-only">An illustration of terpDESK: an agency's Requests board with invented appointments, an interpreter's offer card, and a screenshot of the agency's interpreter roster.</figcaption>
      <p className="absolute -bottom-7 left-0 text-[11px] text-[var(--sage)]">Illustration with invented data. The roster screenshot is from our demo, with names changed.</p>
    </figure>
  );
}
