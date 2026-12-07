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
  /** Same-page links (the header, the skip link) are scrolled by lenis itself, honouring scroll-margin, so a click during wheel inertia is not undone by it. */
  anchors: true,
} as const;

/**
 * Off for someone who asked for less motion, and on a touch screen: lenis leaves touch scrolling alone but still adds non-passive touch listeners
 * to the window, which make a phone wait on the page's script before it scrolls, for no gain (the phone's own scrolling is already smooth).
 */
export const shouldSmoothScroll = (reducedMotion: boolean, coarsePointer: boolean): boolean => !reducedMotion && !coarsePointer;
