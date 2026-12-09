/** Pure rules for a modal panel's focus and dismissal. Shared by the Sheet; knows nothing about what the panel holds. */

/** The next focusable index when Tab (or Shift+Tab) leaves the panel's last (or first) element; -1 when nothing is focusable. */
export function wrapFocusIndex(current: number, count: number, back: boolean): number {
  if (count <= 0) return -1;
  if (back) return current <= 0 ? count - 1 : current - 1;
  return current >= count - 1 ? 0 : current + 1;
}

/**
 * Whether a panel may close. The close button and Cancel always close it; Escape and a tap outside only when the panel says nothing would
 * be lost (a typed form or a drawn signature answers no).
 */
export function shouldDismiss(reason: "escape" | "backdrop" | "button", canDismiss?: () => boolean): boolean {
  if (reason === "button") return true;
  return canDismiss ? canDismiss() : true;
}

/** Where focus goes when a panel closes: back to what opened it, or, when that is gone from the page, to the fallback (the page heading). */
export function returnFocusTarget(previous: HTMLElement | null, fallback: HTMLElement | null): HTMLElement | null {
  return previous && previous.isConnected ? previous : fallback;
}
