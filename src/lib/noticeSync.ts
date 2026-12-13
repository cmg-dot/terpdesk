/**
 * One notice shows in up to three places in a tab: the bell, the top banner and the pop-up. When it is read or closed in one, this
 * tells the others at once (other tabs catch up on the next pulse). Pure apart from the event it sends.
 */

export const NOTICES_CLOSED_EVENT = "terpdesk:notices-closed";

/** The notices that were just read or closed: their ids, or "all" after "Mark all as read". */
export type ClosedNotices = readonly string[] | "all";

const browserTarget = (): EventTarget | null => (typeof window === "undefined" ? null : window);

export function announceNoticesClosed(ids: ClosedNotices, target: EventTarget | null = browserTarget()): void {
  target?.dispatchEvent(new CustomEvent<ClosedNotices>(NOTICES_CLOSED_EVENT, { detail: ids }));
}

/** Listens for closed notices; returns the function that stops listening. */
export function onNoticesClosed(listener: (ids: ClosedNotices) => void, target: EventTarget | null = browserTarget()): () => void {
  if (!target) return () => undefined;
  const handle = (event: Event) => listener((event as CustomEvent<ClosedNotices>).detail);
  target.addEventListener(NOTICES_CLOSED_EVENT, handle);
  return () => target.removeEventListener(NOTICES_CLOSED_EVENT, handle);
}

/**
 * Closes notices everywhere: the server write is sent FIRST, then the tab is told. Next runs server actions one at a time, and a
 * navigation (opening the notice's job) drops every action queued behind the one in flight, so nothing may queue ahead of the write.
 */
export function closeNotices<T>(ids: ClosedNotices, write: () => Promise<T>, target: EventTarget | null = browserTarget()): Promise<T> {
  const sent = write();
  announceNoticesClosed(ids, target);
  return sent;
}

/** The staff banner list after notices closed elsewhere, without a server re-read (which could queue ahead of a write). */
export function bannersAfterClosed<T extends { id: string }>(state: { items: T[]; total: number }, closed: ClosedNotices): { items: T[]; total: number } {
  if (closed === "all") return { items: [], total: 0 };
  const items = withoutClosed(state.items, closed);
  return items.length === state.items.length ? state : { items, total: Math.max(0, state.total - (state.items.length - items.length)) };
}

export const withoutClosed =<T extends { id: string }>(items: readonly T[], closed: ClosedNotices): T[] =>
  closed === "all" ? [] : items.filter((item) => !closed.includes(item.id));

/** Where focus goes after a banner is dismissed: the next banner, else the one before it, else null (the page heading). */
export function focusTargetAfterDismiss(ids: readonly string[], removedId: string): string | null {
  const at = ids.indexOf(removedId);
  if (at < 0) return null;
  return ids[at + 1] ?? ids[at - 1] ?? null;
}
