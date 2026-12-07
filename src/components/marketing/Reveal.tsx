"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { m, useReducedMotion } from "framer-motion";
import { REVEAL_AMOUNT, phaseFor, revealMotion, shouldHide } from "@/components/marketing/motionRules";
import type { RevealPhase } from "@/components/marketing/motionRules";
import { useArmed } from "@/components/marketing/useArmed";

const EASE = [0.22, 1, 0.36, 1] as const;
// If the observer never reports (an old or broken browser), nothing may stay hidden.
const GIVE_UP_MS = 2000;
// Fine steps, so the observer reports at the moment a fifth of a section (or of the screen, for a tall one) crosses in either direction.
const THRESHOLDS = Array.from({ length: 21 }, (_, i) => i / 20);

/** Watches an element for as long as it is on the page: in while enough of it shows, out when not, every time the observer reports. In at once where IntersectionObserver does not exist. */
function useReveal(ref: React.RefObject<Element>): RevealPhase {
  const [phase, setPhase] = useState<RevealPhase>("unknown");
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return setPhase("in");
    let reported = false;
    const observer = new IntersectionObserver(
      (entries) => {
        reported = true;
        const e = entries[entries.length - 1];
        if (e) setPhase(phaseFor({ isIntersecting: e.isIntersecting, ratio: e.intersectionRatio, visibleHeight: e.intersectionRect.height }, REVEAL_AMOUNT, window.innerHeight));
      },
      { threshold: THRESHOLDS },
    );
    observer.observe(node);
    const timer = window.setTimeout(() => !reported && setPhase("in"), GIVE_UP_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [ref]);
  return phase;
}

/**
 * A section that eases into place when a fifth of it is on screen and eases out when it is not, every time (scrolling down or back up). It is
 * drawn fully visible on the server and until the page has hydrated, so nothing depends on JavaScript to be read; and never moved or hidden
 * for reduced motion or in print (landing.css).
 */
export function Reveal({ children, delay = 0, className, id }: { children: ReactNode; delay?: number; className?: string; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const armed = useArmed();
  const reduce = Boolean(useReducedMotion());
  const phase = useReveal(ref);
  const hidden = shouldHide({ armed, inView: phase === "in", reduce });
  return (
    // The observer watches this plain outer box, which never moves; the section itself (the inner div) rises and falls. Were the moving
    // element observed, going out (20px down) would show more of a section resting at the top edge, bring it back in, and so for ever.
    <div ref={ref} id={id} data-reveal="" className={className}>
      <m.div
        data-reveal-inner=""
        initial={false}
        animate={hidden ? { opacity: 0, y: 20 } : { opacity: 1, y: 0 }}
        transition={{ ...revealMotion({ phase, delay }), ease: EASE }}
        className="h-full"
      >
        {children}
      </m.div>
    </div>
  );
}
