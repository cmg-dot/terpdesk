"use client";

import type { ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";

/**
 * The quiet motion shared by both Settings pages. Everything runs under MotionConfig reducedMotion="user": with the device's
 * reduced-motion setting on, movement is dropped and only opacity changes. Only transform and opacity animate, so nothing below
 * moves while a card arrives (no layout shift); the height reveals animate content that is appearing anyway.
 */

const EASE = [0.22, 1, 0.36, 1] as const;

/** The page's column of cards: each SettingsItem inside fades and rises a few pixels, one after another. */
export function SettingsMotion({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <MotionConfig reducedMotion="user">
      <motion.div className={className} initial="hidden" animate="shown" variants={{ hidden: {}, shown: { transition: { staggerChildren: 0.05, delayChildren: 0.02 } } }}>
        {children}
      </motion.div>
    </MotionConfig>
  );
}

export function SettingsItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div data-settings-item="" className={className} variants={{ hidden: { opacity: 0, y: 8 }, shown: { opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE } } }}>
      {children}
    </motion.div>
  );
}

/** A block that opens and closes smoothly (height and opacity) instead of snapping. Nothing animates on first render. */
export function Reveal({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div key="reveal" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: EASE }} style={{ overflow: "hidden" }}>
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** A one-line status that cross-fades when its words change, inside a box that keeps its height (so nothing below jumps). */
export function StatusText({ message, tone, className }: { message: string; tone: "quiet" | "error"; className?: string }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} aria-live="polite" className={`relative min-h-[20px] text-[13px] ${tone === "error" ? "text-red-700" : "text-[var(--sage)]"} ${className ?? ""}`}>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={message} className="block" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
          {message}
        </motion.span>
      </AnimatePresence>
    </p>
  );
}
