/**
 * How the bell shows a notice: its category (colour and icon), how long ago it arrived, and where it opens. Pure, so the popover and
 * its tests share one set of rules. Notices carry no category of their own (no migration): it is read from the banner kind first,
 * then from the words of the title, which the server writes from a fixed list (lib/lifecycleAlerts.ts, lib/stateVoidNotice.ts, ...).
 */

export type NotificationCategory = "booked" | "cancelled" | "attention" | "hours" | "offer" | "message" | "system";
export type NotificationFilter = "all" | "unread";

/** The badge behind each icon. Hued tints are re-pointed for dark mode by interpreter-dark.generated.css; --tint follows the accent. */
export const CATEGORY_TONE: Record<NotificationCategory, string> = {
  booked: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-rose-50 text-rose-700",
  attention: "bg-amber-50 text-amber-800",
  hours: "bg-sky-50 text-sky-700",
  offer: "bg-[var(--tint)] text-[var(--tint-ink)]",
  message: "bg-[var(--tint)] text-[var(--tint-ink)]",
  system: "bg-slate-100 text-slate-700",
};

/** Row text colours, checked for 4.5:1 on read, unread and hovered rows in both schemes. */
export const ROW_TEXT = { title: "text-gray-900", titleRead: "text-gray-700", body: "text-gray-600", meta: "text-gray-600" } as const;

const BY_KIND: Record<string, NotificationCategory> = {
  offer_accepted: "booked",
  booking_added: "booked",
  offer_declined: "cancelled",
  offer_expired: "cancelled",
  booking_cancelled: "cancelled",
  booking_removed: "cancelled",
  offer_question: "message",
  question_answered: "message",
  booking_time_changed: "offer",
};

/** First match wins: a notice that needs a check outranks the cancellation it is about. */
const BY_TITLE: [RegExp, NotificationCategory][] = [
  [/needs? (a )?(check|review|look)|needs? an interpreter|differs|correction|without a request|not in terpdesk/, "attention"],
  [/cancel|declin|void|withdrawn|removed|expired|given back|closed/, "cancelled"],
  [/accepted|booked|assigned|confirmed/, "booked"],
  [/hours|timesheet|verification/, "hours"],
  [/question|message|answered/, "message"],
  [/offer|request|job|schedule|booking|appointment/, "offer"],
];

export function categoryOf(n: { title: string; type: string; kind?: string | null }): NotificationCategory {
  // Join requests, website profiles, connections and email changes: account notices, never job news.
  if (n.type === "agency") return "system";
  if (n.kind && BY_KIND[n.kind]) return BY_KIND[n.kind];
  const title = n.title.toLowerCase();
  return BY_TITLE.find(([re]) => re.test(title))?.[1] ?? "system";
}

const BY_PATH: [RegExp, string][] = [
  [/#staffing$/, "Open Staffing"],
  [/^\/inbox\b/, "Open Inbox"],
  [/^\/hours-review\b/, "Review Hours"],
  [/^\/jobs\/[^/?#]+/, "View Job"],
  [/^\/jobs\b/, "Open Jobs"],
  [/^\/requests\/[^/?#]+/, "Open Request"],
  [/^\/requests\b/, "Open Requests"],
  [/^\/interpreters\?tab=requests/, "Open Join Requests"],
  [/^\/interpreters\?tab=website/, "Open Website Profiles"],
  [/^\/interpreters\/[^/?#]+/, "View Interpreter"],
  [/^\/interpreters\b/, "Open Interpreters"],
  [/^\/agencies\b/, "Open Agencies"],
  [/^\/profile\b/, "Open Profile"],
];

/** The inline action under a notice that opens somewhere; null when it opens nowhere. */
export function actionLabel(href: string | null): string | null {
  if (!href) return null;
  return BY_PATH.find(([re]) => re.test(href))?.[1] ?? "Open";
}

/** Just now, 12m ago, 3h ago, then the date (Dec 15), with the year once it is not this year. */
export function relativeTime(iso: string, now: Date): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return "";
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ago`;
  const sameYear = at.getFullYear() === now.getFullYear();
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

export function filterNotifications<T extends { isRead: boolean }>(items: readonly T[], filter: NotificationFilter): T[] {
  return filter === "unread" ? items.filter((n) => !n.isRead) : [...items];
}
