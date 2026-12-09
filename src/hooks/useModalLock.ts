"use client";

import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import { focusAfterClose, wrapFocusIndex } from "@/lib/focusTrap";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The page heading, made focusable on the fly, for when the element that opened a panel is no longer on the page. */
export function pageHeading(): HTMLElement | null {
  const heading = document.querySelector<HTMLElement>("main h1") ?? document.querySelector<HTMLElement>("h1");
  if (heading && !heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  return heading;
}

/**
 * While `open`: the page behind does not scroll (its position is kept), Tab and Shift+Tab stay inside `panel`, and `initialFocus` takes focus.
 * On close, focus goes where `returnFocus` says, else back to what had it before, else to the page heading (without scrolling).
 */
export function useModalLock(open: boolean, panel: RefObject<HTMLElement>, initialFocus: RefObject<HTMLElement>, returnFocus?: () => HTMLElement | null): void {
  // Read at close time through a ref: callers pass a fresh function each render.
  const choose = useRef(returnFocus);
  choose.current = returnFocus;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const scrollY = window.scrollY;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    initialFocus.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !panel.current) return;
      const items = Array.from(panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (items.length === 0) return;
      const at = items.indexOf(document.activeElement as HTMLElement);
      const leaving = at === -1 || (e.shiftKey ? at === 0 : at === items.length - 1);
      if (!leaving) return;
      e.preventDefault();
      items[at === -1 ? 0 : wrapFocusIndex(at, items.length, e.shiftKey)]?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      window.scrollTo(0, scrollY);
      const { target, preventScroll } = focusAfterClose(previous, choose.current, pageHeading());
      target?.focus({ preventScroll });
    };
  }, [open, panel, initialFocus]);
}
