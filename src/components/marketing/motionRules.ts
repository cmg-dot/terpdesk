/** The landing page's motion rules. Pure, so the rules that keep content visible can be tested without a browser. */

/** The spring every micro-interaction uses: the same feel as the app's own toggle pills. */
export const SPRING = { type: "spring", stiffness: 400, damping: 30 } as const;

export const REVEAL_AMOUNT = 0.2;

/**
 * Whether a section waiting to be revealed is hidden right now. Only after the page has hydrated ("armed"), only until it has been seen,
 * and never for someone who asked for less motion. On the server and in the first client render nothing is hidden, so a visitor with
 * JavaScript off, a script that fails, or a crawler reads everything.
 */
export function shouldHide(state: { armed: boolean; inView: boolean; reduce: boolean }): boolean {
  return state.armed && !state.inView && !state.reduce;
}

export interface Sighting {
  isIntersecting: boolean;
  /** The share of the element that is visible (0 to 1). */
  ratio: number;
  /** How many pixels of the element are visible. */
  visibleHeight: number;
}

/**
 * Whether an element has been seen enough to reveal it: a fifth of it, or (for an element taller than the screen, which can never show
 * a fifth of itself) a fifth of the screen's height of it. So nothing can stay hidden for being too tall.
 */
export function isRevealed(s: Sighting, amount: number, viewportHeight: number): boolean {
  return s.isIntersecting && (s.ratio >= amount || s.visibleHeight >= amount * viewportHeight);
}
