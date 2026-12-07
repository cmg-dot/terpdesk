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

/** Where a section is in its reveal: not yet reported by the observer, on screen enough, or off (or not enough on) screen. */
export type RevealPhase = "unknown" | "in" | "out";

/**
 * Whether a section is in or out right now: the same fifth-of-it (or fifth-of-the-screen for a tall one) rule as `isRevealed`, applied every time
 * the observer reports, so a section eases in when scrolled to and out when scrolled past, going down or coming back up.
 */
export const phaseFor = (s: Sighting, amount: number, viewportHeight: number): "in" | "out" => (isRevealed(s, amount, viewportHeight) ? "in" : "out");

/**
 * How a reveal moves. Before the first report there is no animation (a section already on screen at load must not flash); going in takes half
 * a second after its delay; going out is a little quicker and never waits.
 */
export function revealMotion(s: { phase: RevealPhase; delay: number }): { duration: number; delay: number } {
  if (s.phase === "unknown") return { duration: 0, delay: 0 };
  return s.phase === "in" ? { duration: 0.5, delay: s.delay } : { duration: 0.35, delay: 0 };
}

/** How a FAQ answer opens and closes (height and opacity): a third of a second, and at once for someone who asked for less motion. */
export const faqMotion = (reduce: boolean) => ({ duration: reduce ? 0 : 0.35, ease: [0.22, 1, 0.36, 1] as const });
