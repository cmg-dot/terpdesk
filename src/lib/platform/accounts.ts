import { relativeTime } from "@/lib/notificationView";

/**
 * The platform panel's Accounts tab and KPI strip, built from plain rows (lib/platform/queries.ts loads them). Pure, so it is tested
 * without a database. Account metadata only: names, sign-in emails, roles, activity times, Pro status and job COUNTS.
 */

export type AccountKind = "agency" | "registered" | "email_only";
export type AccountFilter = "all" | AccountKind;
export type PlatformTab = "accounts" | "subscriptions" | "agencies" | "health";
export type ProLabel = "Free" | "Trial" | "Pro" | "Cancelling" | "Past due" | "Ended";

export interface UserRow { id: string; name: string; email: string; role: "agency" | "interpreter"; createdAt: Date }
export interface ProfileRow { id: string; name: string; email: string; userId: string | null; createdAt: Date }
export interface SubscriptionRow { interpreterId: string; status: string; cancelAtPeriodEnd: boolean; currentPeriodEnd: Date | null; pastDueSince: Date | null; updatedAt: Date }

export interface Sources {
  users: UserRow[];
  profiles: ProfileRow[];
  /** user id -> last seen */
  presence: Map<string, Date>;
  /** user id -> last successful sign-in */
  lastSignIn: Map<string, Date>;
  /** user ids with a confirmed 2-step device */
  twoStep: Set<string>;
  /** interpreter id -> subscription */
  subscriptions: Map<string, SubscriptionRow>;
  /** interpreter id -> offer counts */
  offers: Map<string, { offered: number; booked: number }>;
}

export interface Account {
  key: string;
  name: string;
  email: string;
  kind: AccountKind;
  lastSeenAt: Date | null;
  lastSignInAt: Date | null;
  /** null when there is no login to have it (email-only). */
  twoStep: boolean | null;
  /** null for agency staff and email-only profiles. */
  pro: ProLabel | null;
  /** null for agency staff. */
  offered: number | null;
  booked: number | null;
}

export const ONLINE_MS = 5 * 60_000;
export const ACTIVE_MS = 15 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

export const TABS: { id: PlatformTab; label: string }[] = [
  { id: "accounts", label: "Accounts" },
  { id: "subscriptions", label: "Subscriptions" },
  { id: "agencies", label: "Agencies" },
  { id: "health", label: "System health" },
];
export const FILTERS: { id: AccountFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "registered", label: "Registered" },
  { id: "email_only", label: "Email-only" },
  { id: "agency", label: "Agency staff" },
];

/** Only known words come out, so nothing typed into the URL reaches the page or the audit log. */
export const parseTab = (raw: unknown): PlatformTab => TABS.find((t) => t.id === raw)?.id ?? "accounts";
export const parseFilter = (raw: unknown): AccountFilter => FILTERS.find((f) => f.id === raw)?.id ?? "all";

export function proLabel(sub: { status: string; cancelAtPeriodEnd: boolean } | undefined): ProLabel {
  if (!sub || sub.status === "none") return "Free";
  if (sub.status === "trialing") return "Trial";
  if (sub.status === "active") return sub.cancelAtPeriodEnd ? "Cancelling" : "Pro";
  if (sub.status === "past_due") return "Past due";
  return "Ended";
}

export function presenceOf(lastSeen: Date | null, now: Date): { tone: "online" | "active" | "idle" | "never"; label: string } {
  if (!lastSeen) return { tone: "never", label: "Never" };
  const age = now.getTime() - lastSeen.getTime();
  if (age < ONLINE_MS) return { tone: "online", label: "Online now" };
  if (age < ACTIVE_MS) return { tone: "active", label: `Active ${Math.floor(age / 60_000)}m ago` };
  return { tone: "idle", label: relativeTime(lastSeen.toISOString(), now) };
}

export function buildAccounts(s: Sources): Account[] {
  const profileOf = new Map(s.profiles.filter((p) => p.userId).map((p) => [p.userId as string, p]));
  const fromUsers = s.users.map((u): Account => {
    const profile = u.role === "interpreter" ? profileOf.get(u.id) : undefined;
    const jobs = profile ? s.offers.get(profile.id) : undefined;
    return {
      key: u.id,
      name: u.name,
      email: u.email,
      kind: u.role === "agency" ? "agency" : "registered",
      lastSeenAt: s.presence.get(u.id) ?? null,
      lastSignInAt: s.lastSignIn.get(u.id) ?? null,
      twoStep: s.twoStep.has(u.id),
      pro: u.role === "agency" ? null : proLabel(profile ? s.subscriptions.get(profile.id) : undefined),
      offered: u.role === "agency" ? null : (jobs?.offered ?? 0),
      booked: u.role === "agency" ? null : (jobs?.booked ?? 0),
    };
  });
  const emailOnly = s.profiles.filter((p) => !p.userId).map((p): Account => ({
    key: p.id,
    name: p.name,
    email: p.email,
    kind: "email_only",
    lastSeenAt: null,
    lastSignInAt: null,
    twoStep: null,
    pro: null,
    offered: s.offers.get(p.id)?.offered ?? 0,
    booked: s.offers.get(p.id)?.booked ?? 0,
  }));
  return [...fromUsers, ...emailOnly].sort((a, b) => {
    const seen = (b.lastSeenAt?.getTime() ?? -1) - (a.lastSeenAt?.getTime() ?? -1);
    return seen !== 0 ? seen : a.name.localeCompare(b.name);
  });
}

export const filterAccounts = (accounts: readonly Account[], filter: AccountFilter): Account[] =>
  filter === "all" ? [...accounts] : accounts.filter((a) => a.kind === filter);

export function accountCounts(accounts: readonly Account[]): Record<AccountFilter, number> {
  const n = (k: AccountKind) => accounts.filter((a) => a.kind === k).length;
  return { all: accounts.length, registered: n("registered"), email_only: n("email_only"), agency: n("agency") };
}

export interface Kpis { onlineNow: number; active24h: number; interpreterLogins: number; emailOnly: number; pro: number; trial: number; lastInboundAt: Date | null }

export function overview(s: Sources, lastInboundAt: Date | null, now: Date): Kpis {
  const seen = Array.from(s.presence.values()).map((d) => now.getTime() - d.getTime());
  const labels = Array.from(s.subscriptions.values()).map((sub) => proLabel(sub));
  return {
    onlineNow: seen.filter((age) => age < ONLINE_MS).length,
    active24h: seen.filter((age) => age < DAY_MS).length,
    interpreterLogins: s.users.filter((u) => u.role === "interpreter").length,
    emailOnly: s.profiles.filter((p) => !p.userId).length,
    pro: labels.filter((l) => l === "Pro" || l === "Cancelling" || l === "Past due").length,
    trial: labels.filter((l) => l === "Trial").length,
    lastInboundAt,
  };
}

/** A calendar date for things that may be in the future (a renewal), where "3h ago" would be wrong. */
export const formatDay = (d: Date | null): string =>
  d ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
