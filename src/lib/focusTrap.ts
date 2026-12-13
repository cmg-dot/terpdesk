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

/** Where focus goes in a newly revealed list row: its checkbox, or the row itself when the checkbox is disabled (Pro has lapsed). */
export function revealFocusTarget(row: HTMLElement | null): HTMLElement | null {
  if (!row) return null;
  return row.querySelector<HTMLElement>("input:not(:disabled)") ?? row;
}

/**
 * After a banner is dismissed: focus the dismiss button of the banner `id` names (lib/noticeSync.ts focusTargetAfterDismiss), else the
 * page's heading (made focusable for this), so keyboard and screen reader users aren't dropped at the top of the document.
 */
export function focusDismissTarget(id: string | null, root: ParentNode = document): void {
  const next = id ? root.querySelector<HTMLElement>(`[data-dismiss-id="${CSS.escape(id)}"]`) : null;
  if (next) return next.focus();
  const heading = root.querySelector<HTMLElement>("main h1");
  if (!heading) return;
  if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  heading.focus();
}

/** Where focus goes when a panel closes: back to what opened it, or, when that is gone from the page, to the fallback (the page heading). */
export function returnFocusTarget(previous: HTMLElement | null, fallback: HTMLElement | null): HTMLElement | null {
  return previous && previous.isConnected ? previous : fallback;
}

/**
 * Where focus goes when a panel closes, and whether moving it may scroll: the caller's choice first (the trigger may be about to go away,
 * or something new is the natural next stop), then the trigger if it is still on the page, then the fallback (the page heading), which is
 * focused without scrolling so the page does not jump to the top.
 */
export function focusAfterClose(previous: HTMLElement | null, choose: (() => HTMLElement | null) | undefined, fallback: HTMLElement | null): { target: HTMLElement | null; preventScroll: boolean } {
  const chosen = choose?.() ?? null;
  if (chosen) return { target: chosen, preventScroll: false };
  if (previous && previous.isConnected) return { target: previous, preventScroll: false };
  return { target: fallback, preventScroll: true };
}
