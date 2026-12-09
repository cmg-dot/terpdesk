"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { X } from "lucide-react";
import { SCROLLBAR_CLASS } from "@/components/ui/popoverStyles";
import { useModalLock } from "@/hooks/useModalLock";
import { shouldDismiss } from "@/lib/focusTrap";

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Asked before Escape or a tap outside closes the sheet: answer false while something typed or drawn would be lost. */
  canDismiss?: () => boolean;
  title: string;
  description?: ReactNode;
  /** md: about 480 px wide from the small breakpoint (a form); lg: about 640 px (the sign-off, the invoice preview). */
  size?: "md" | "lg";
  /** Stays pinned under the scrolling body (the actions). */
  footer?: ReactNode;
  /** Switches the Close button off (while a save is in flight, so closing cannot drop what it is saving). */
  closeDisabled?: boolean;
  /** Where focus goes on close when not simply back to what opened it (that may be about to disappear), or null for the default. */
  returnFocus?: () => HTMLElement | null;
  children: ReactNode;
}

const WIDTH = { md: "sm:max-w-[480px]", lg: "sm:max-w-[640px]" } as const;

/**
 * The panel itself: a header (title, description, Close), a body that scrolls with the house scrollbar (a stable gutter, so a scrollbar
 * appearing never resizes a signature pad), and a pinned footer. No portal and no motion, so it renders anywhere (and in tests).
 */
export function SheetPanel({ title, description, size = "md", footer, children, onClose, closeDisabled = false, titleRef, panelRef }: SheetProps & { titleRef?: RefObject<HTMLHeadingElement>; panelRef?: RefObject<HTMLDivElement> }) {
  const titleId = useId();
  return (
    <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} className={`flex h-full w-full flex-col bg-white shadow-2xl ${WIDTH[size]}`}>
      <div className="flex items-start justify-between gap-3 border-b border-[var(--banner-edge)] px-4 py-3 sm:px-6 sm:py-4">
        <div className="min-w-0">
          <h2 id={titleId} ref={titleRef} tabIndex={-1} className="text-[18px] font-semibold text-[var(--ink)] outline-none">{title}</h2>
          {description && <div className="mt-0.5 text-[13px] text-[var(--sage)]">{description}</div>}
        </div>
        <button type="button" aria-label="Close" onClick={onClose} disabled={closeDisabled} className="-mr-1 inline-flex disabled:cursor-not-allowed disabled:opacity-40 h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--sage)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div data-sheet-body="" className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 [scrollbar-gutter:stable] sm:px-6 ${SCROLLBAR_CLASS}`}>{children}</div>
      {footer && <div data-sheet-footer="" className="border-t border-[var(--banner-edge)] bg-white px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 sm:px-6 sm:pb-4">{footer}</div>}
    </div>
  );
}

/** Whether the screen is at least the small breakpoint (the sheet is a side drawer there, full screen below). Read once per opening. */
const wide = (): boolean => typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches;

/**
 * The shared sheet: a right-hand drawer from 640 px, full screen below. Drawn into the page body (a moving ancestor would otherwise trap a
 * fixed panel), it slides in (or only fades with reduced motion), locks the page behind, keeps focus inside and gives it back on close.
 */
export function Sheet(props: SheetProps) {
  const { open, onClose, canDismiss, returnFocus } = props;
  const [host, setHost] = useState<HTMLElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const reduce = useReducedMotion();
  const [isWide, setIsWide] = useState(true);
  useEffect(() => setHost(document.body), []);
  useEffect(() => {
    if (open) setIsWide(wide());
  }, [open]);
  useModalLock(open && host !== null, panelRef, titleRef, returnFocus);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && shouldDismiss("escape", canDismiss)) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, canDismiss]);

  if (!host) return null;
  const offscreen = reduce ? { opacity: 0 } : isWide ? { x: "100%" } : { y: "100%" };
  const onscreen = reduce ? { opacity: 1 } : { x: 0, y: 0 };
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[100] flex justify-end">
          <motion.div
            aria-hidden="true"
            className="absolute inset-0 hidden bg-black/40 sm:block"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.2 }}
            onMouseDown={() => {
              if (shouldDismiss("backdrop", canDismiss)) onClose();
            }}
          />
          <motion.div className="relative flex h-full w-full justify-end sm:w-auto" initial={offscreen} animate={onscreen} exit={offscreen} transition={{ duration: 0.2, ease: "easeOut" }}>
            <SheetPanel {...props} titleRef={titleRef} panelRef={panelRef} />
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    host,
  );
}
