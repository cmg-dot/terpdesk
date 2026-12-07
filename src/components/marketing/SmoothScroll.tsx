"use client";

import { useEffect } from "react";
import { LENIS_OPTIONS, shouldSmoothScroll } from "@/components/marketing/smoothScrollRules";

/**
 * Starts inertial smooth scrolling on the landing page, and only there: this is mounted by LandingPage and by nothing else, and everything it
 * starts is undone when the page unmounts, so a signed-in route never inherits it. It draws nothing. The library is loaded lazily after
 * the page has hydrated (it is not part of the first-load JavaScript), only when the visitor has not asked for reduced motion, and it follows
 * the preference if it changes while the page is open.
 */
export function SmoothScroll(): null {
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    let lenis: { destroy: () => void } | null = null;
    let gone = false;
    const stop = () => {
      lenis?.destroy();
      lenis = null;
    };
    const start = async () => {
      if (lenis || !shouldSmoothScroll(query.matches)) return;
      const { default: Lenis } = await import("lenis");
      if (gone || lenis || !shouldSmoothScroll(query.matches)) return;
      lenis = new Lenis(LENIS_OPTIONS);
    };
    const onChange = () => (query.matches ? stop() : void start());
    query.addEventListener("change", onChange);
    void start();
    return () => {
      gone = true;
      query.removeEventListener("change", onChange);
      stop();
    };
  }, []);
  return null;
}
