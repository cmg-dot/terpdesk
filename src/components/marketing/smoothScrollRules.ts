/**
 * Inertial smooth scrolling for the landing page (SmoothScroll.tsx). Pure, so the rules can be tested without a browser.
 * It is the wheel only: touch scrolling stays the phone's own, which is already smooth and has its own momentum.
 */
export const LENIS_OPTIONS = {
  /** How much of the remaining distance is covered each frame: lower is floatier. */
  lerp: 0.1,
  smoothWheel: true,
  syncTouch: false,
  /** Lenis runs its own animation-frame loop and stops it on destroy. */
  autoRaf: true,
} as const;

/** Off for someone who asked for less motion, on otherwise. */
export const shouldSmoothScroll = (reducedMotion: boolean): boolean => !reducedMotion;
