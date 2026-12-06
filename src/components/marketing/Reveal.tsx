"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { m, useReducedMotion } from "framer-motion";
import { REVEAL_AMOUNT, isRevealed, shouldHide } from "@/components/marketing/motionRules";
import { useArmed } from "@/components/marketing/useArmed";

const EASE = [0.22, 1, 0.36, 1] as const;
// If the observer never reports (an old or broken browser), nothing may stay hidden.
const GIVE_UP_MS = 2000;

/** Tells when an element has been seen enough, once. Reports true at once where IntersectionObserver does not exist. */
function useSeen(ref: React.RefObject<Element>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return setSeen(true);
    let reported = false;
    const observer = new IntersectionObserver(
      (entries) => {
        reported = true;
        for (const e of entries) {
          if (isRevealed({ isIntersecting: e.isIntersecting, ratio: e.intersectionRatio, visibleHeight: e.intersectionRect.height }, REVEAL_AMOUNT, window.innerHeight)) {
            setSeen(true);
            observer.disconnect();
            return;
          }
        }
      },
      { threshold: [0, 0.05, REVEAL_AMOUNT] },
    );
    observer.observe(node);
    const timer = window.setTimeout(() => !reported && setSeen(true), GIVE_UP_MS);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [ref]);
  return seen;
}

/**
 * A section that rises into place once it has been seen (once, a fifth of it). It is drawn fully visible on the server and until the page
 * has hydrated, so nothing depends on JavaScript to be read; only then is it eased out of sight and back in as it scrolls into view.
 */
export function Reveal({ children, delay = 0, className, id }: { children: ReactNode; delay?: number; className?: string; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const armed = useArmed();
  const reduce = Boolean(useReducedMotion());
  const seen = useSeen(ref);
  const hidden = shouldHide({ armed, inView: seen, reduce });
  return (
    <m.div
      ref={ref}
      id={id}
      data-reveal=""
      initial={false}
      animate={hidden ? { opacity: 0, y: 20 } : { opacity: 1, y: 0 }}
      transition={hidden ? { duration: 0 } : { duration: 0.5, ease: EASE, delay }}
      className={className}
    >
      {children}
    </m.div>
  );
}
