"use client";

import { useEffect } from "react";
import { LENIS_OPTIONS, shouldSmoothScroll } from "@/components/marketing/smoothScrollRules";

/**
 * Starts inertial smooth scrolling on the landing page, and only there: this is mounted by LandingPage and by nothing else, and everything it
 * starts is undone when the page unmounts, so a signed-in route never inherits it. It draws nothing. The library is loaded lazily after
 * the page has hydrated (it is not part of the first-load JavaScript), only when the visitor has not asked for reduced motion and is not on a touch
 * screen, and it follows either preference if it changes while the page is open.
 */
export function SmoothScroll(): null {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = window.matchMedia("(pointer: coarse)");
    const allowed = () => shouldSmoothScroll(reduced.matches, coarse.matches);
    let lenis: { destroy: () => void } | null = null;
    let gone = false;
    const stop = () => {
      lenis?.destroy();
      lenis = null;
    };
    const start = async () => {
      if (lenis || !allowed()) return;
      const { default: Lenis } = await import("lenis");
      if (gone || lenis || !allowed()) return;
      lenis = new Lenis(LENIS_OPTIONS);
    };
    const onChange = () => (allowed() ? void start() : stop());
    reduced.addEventListener("change", onChange);
    coarse.addEventListener("change", onChange);
    void start();
    return () => {
      gone = true;
      reduced.removeEventListener("change", onChange);
      coarse.removeEventListener("change", onChange);
      stop();
    };
  }, []);
  return null;
}
