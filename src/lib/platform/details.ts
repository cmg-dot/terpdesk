import { FILTERS, proLabel, TABS } from "@/lib/platform/accounts";
import type { AccountKind, ProLabel } from "@/lib/platform/accounts";
import { ACTIVITY_FILTERS, PLAN_FILTERS, SORTS } from "@/lib/platform/accountQuery";

/**
 * The account drawer, the Agencies tab and the access log, built from plain rows (lib/platform/detailQueries.ts loads them). Pure.
 * Account metadata, statuses and counts only.
 */

export type RosterStatus = "Approved" | "Archived" | "Pending" | "Declined" | "Removed";

export function rosterLabel(status: string, isActive: boolean): RosterStatus {
  if (status === "approved") return isActive ? "Approved" : "Archived";
  if (status === "pending") return "Pending";
  if (status === "rejected") return "Declined";
  return "Removed";
}

/** The Stripe dashboard page for a customer, only for a well-formed customer id (so nothing odd is ever put into an address). */
export function stripeCustomerUrl(id: string | null | undefined): string | null {
  return typeof id === "string" && /^cus_[A-Za-z0-9]{6,}$/.test(id) ? `https://dashboard.stripe.com/customers/${id}` : null;
}

export interface RawAccountDetail {
  key: string;
  kind: AccountKind;
  name: string;
  email: string;
  createdAt: Date;
  lastSignInAt: Date | null;
  lastSeenAt: Date | null;
  twoStep: boolean | null;
  roster: { agencyId: string; status: string; isActive: boolean }[];
  jobs: { offered: number; booked: number; completed: number } | null;
  subscription: { status: string; cancelAtPeriodEnd: boolean; currentPeriodEnd: Date | null; stripeCustomerId: string | null } | null;
}

export interface Billing {
  label: ProLabel;
  /** What the date means for this status, or null when there is no period to show. */
  period: "Trial ends" | "Renews" | "Ends" | "Period ends" | "Ended" | null;
  periodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  stripeUrl: string | null;
}

export interface AccountDetail extends Omit<RawAccountDetail, "roster" | "subscription"> {
  roster: { agency: string; status: RosterStatus }[];
  /** Interpreter logins only. */
  billing: Billing | null;
}

function billingOf(sub: RawAccountDetail["subscription"]): Billing {
  const label = proLabel(sub ?? undefined);
  const stripeUrl = stripeCustomerUrl(sub?.stripeCustomerId);
  if (!sub || label === "Free") return { label: "Free", period: null, periodEnd: null, cancelAtPeriodEnd: false, stripeUrl };
  const period: Billing["period"] =
    sub.status === "trialing" ? "Trial ends" : sub.status === "active" ? (sub.cancelAtPeriodEnd ? "Ends" : "Renews") : sub.status === "past_due" ? "Period ends" : "Ended";
  return { label, period, periodEnd: sub.currentPeriodEnd, cancelAtPeriodEnd: sub.cancelAtPeriodEnd, stripeUrl };
}

export function buildAccountDetail(raw: RawAccountDetail, agencyName: (id: string) => string): AccountDetail {
  const { subscription, roster, ...rest } = raw;
  return {
    ...rest,
    roster: roster.map((r) => ({ agency: agencyName(r.agencyId), status: rosterLabel(r.status, r.isActive) })),
    billing: raw.kind === "registered" ? billingOf(subscription) : null,
  };
}

export interface AgencyInputs {
  roster: { agencyId: string; status: string; isActive: boolean; n: number }[];
  /** Join codes that have not been revoked (the hash and the hint are never read). */
  joinCodes: { agencyId: string; expiresAt: Date }[];
  /** Jobs have no agency column: the workspace's own agency owns them all. */
  jobs: { total: number; last30: number };
  lastInbound: { agencyId: string; at: Date | null }[];
}

export interface AgencyRow {
  id: string;
  name: string;
  approved: number;
  archived: number;
  pending: number;
  /** When the active join code expires, or null when there is none. */
  joinCodeUntil: Date | null;
  jobs: { total: number; last30: number } | null;
  lastInboundAt: Date | null;
}

export function buildAgencies(input: AgencyInputs, own: { id: string; name: string }, now: Date): AgencyRow[] {
  const others = new Set([...input.roster, ...input.joinCodes, ...input.lastInbound].map((r) => r.agencyId).filter((id) => id !== own.id));
  return [own.id, ...Array.from(others).sort()].map((id) => {
    const count = (match: (r: AgencyInputs["roster"][number]) => boolean) => input.roster.filter((r) => r.agencyId === id && match(r)).reduce((sum, r) => sum + r.n, 0);
    const live = input.joinCodes.filter((c) => c.agencyId === id && c.expiresAt.getTime() > now.getTime()).map((c) => c.expiresAt.getTime());
    return {
      id,
      name: id === own.id ? own.name : id,
      approved: count((r) => r.status === "approved" && r.isActive),
      archived: count((r) => r.status === "approved" && !r.isActive),
      pending: count((r) => r.status === "pending"),
      joinCodeUntil: live.length ? new Date(Math.max(...live)) : null,
      jobs: id === own.id ? input.jobs : null,
      lastInboundAt: input.lastInbound.find((r) => r.agencyId === id)?.at ?? null,
    };
  });
}

const labelOf = (list: { id: string; label: string }[], value: string | undefined, skip: string): string | null =>
  value && value !== skip ? (list.find((o) => o.id === value)?.label ?? null) : null;

/**
 * One access-log line in words, from known keys and known values only: anything else in the stored details (a typed search, a
 * tampered value) is dropped, never echoed.
 */
export function summarizeAccess(details: string | null): string {
  const pairs = new Map(
    (details ?? "")
      .split(";")
      .map((part) => part.split("=").map((s) => s.trim()))
      .filter((kv): kv is [string, string] => kv.length === 2 && Boolean(kv[0])),
  );
  const tab = TABS.find((t) => t.id === pairs.get("tab"))?.label;
  if (!tab) return "Platform";
  const page = pairs.get("page");
  const parts = [
    tab,
    labelOf(FILTERS, pairs.get("show"), "all"),
    labelOf(PLAN_FILTERS, pairs.get("plan"), "all"),
    labelOf(ACTIVITY_FILTERS, pairs.get("activity"), "any"),
    labelOf(SORTS, pairs.get("sort"), "recent"),
    pairs.get("search") === "yes" ? "searched" : null,
    page && /^\d+$/.test(page) && Number(page) > 1 ? `page ${Number(page)}` : null,
    /^[0-9a-f-]{36}$/i.test(pairs.get("account") ?? "") ? "account details" : null,
  ];
  return parts.filter(Boolean).join(" · ");
}
