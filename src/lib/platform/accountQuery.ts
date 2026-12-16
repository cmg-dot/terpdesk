import { ONLINE_MS, parseFilter } from "@/lib/platform/accounts";
import type { Account, AccountFilter, ProLabel } from "@/lib/platform/accounts";

/**
 * The Accounts tab's search, filters, sort and pages, all carried in the URL so every view has its own address and the browser's Back
 * button works. Pure (the page runs it on the server; the controls build their links with accountsHref on the client).
 */

export type PlanFilter = "all" | "pro" | "trial" | "past_due" | "free";
export type ActivityFilter = "any" | "online" | "active24h" | "never";
export type AccountSort = "recent" | "name" | "booked";

export interface AccountQuery {
  show: AccountFilter;
  plan: PlanFilter;
  activity: ActivityFilter;
  sort: AccountSort;
  q: string;
  page: number;
  /** The account open in the detail drawer (a login's or an email-only profile's id), or "". */
  account: string;
}

export const PAGE_SIZE = 25;
const MAX_QUERY = 100;
const DAY_MS = 24 * 60 * 60_000;

export const PLAN_FILTERS: { id: PlanFilter; label: string }[] = [
  { id: "all", label: "All plans" },
  { id: "pro", label: "Pro" },
  { id: "trial", label: "Trial" },
  { id: "past_due", label: "Past due" },
  { id: "free", label: "Free" },
];
export const ACTIVITY_FILTERS: { id: ActivityFilter; label: string }[] = [
  { id: "any", label: "Any activity" },
  { id: "online", label: "Online now" },
  { id: "active24h", label: "Active 24h" },
  { id: "never", label: "Never signed in" },
];
export const SORTS: { id: AccountSort; label: string }[] = [
  { id: "recent", label: "Recently active" },
  { id: "name", label: "Name (A-Z)" },
  { id: "booked", label: "Most jobs booked" },
];

export const DEFAULT_QUERY: AccountQuery = { show: "all", plan: "all", activity: "any", sort: "recent", q: "", page: 1, account: "" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pro counts a subscription that is cancelling (still paid up); Free counts one that has ended. Logins without a plan match only "all". */
const PLAN_LABELS: Record<Exclude<PlanFilter, "all">, ProLabel[]> = { pro: ["Pro", "Cancelling"], trial: ["Trial"], past_due: ["Past due"], free: ["Free", "Ended"] };

const pick = <T extends string>(list: { id: T }[], raw: unknown, fallback: T): T => list.find((o) => o.id === raw)?.id ?? fallback;
const text = (raw: unknown): string => (typeof raw === "string" ? raw.trim().slice(0, MAX_QUERY) : "");

export function parseAccountQuery(params: Record<string, string | string[] | undefined>): AccountQuery {
  const rawPage = params.page;
  const page = typeof rawPage === "string" && /^\d+$/.test(rawPage) ? Math.max(1, Number(rawPage)) : 1;
  return {
    show: parseFilter(params.show),
    plan: pick(PLAN_FILTERS, params.plan, "all"),
    activity: pick(ACTIVITY_FILTERS, params.activity, "any"),
    sort: pick(SORTS, params.sort, "recent"),
    q: text(params.q),
    page,
    account: typeof params.account === "string" && UUID.test(params.account) ? params.account : "",
  };
}

const seenWithin = (a: Account, ms: number, now: Date) => a.lastSeenAt !== null && now.getTime() - a.lastSeenAt.getTime() < ms;
const byName = (a: Account, b: Account) => a.name.localeCompare(b.name);
const SORTERS: Record<AccountSort, (a: Account, b: Account) => number> = {
  recent: (a, b) => (b.lastSeenAt?.getTime() ?? -1) - (a.lastSeenAt?.getTime() ?? -1) || byName(a, b),
  name: byName,
  booked: (a, b) => (b.booked ?? -1) - (a.booked ?? -1) || byName(a, b),
};

export interface AccountPage {
  rows: Account[];
  total: number;
  /** The page shown: the one asked for, kept between 1 and the last page. */
  page: number;
  pageCount: number;
  /** 1-based positions of the first and last row shown; 0 when nothing matches. */
  from: number;
  to: number;
}

export function queryAccounts(accounts: readonly Account[], query: AccountQuery, now: Date): AccountPage {
  const needle = query.q.trim().toLowerCase();
  const matches = accounts
    .filter((a) => query.show === "all" || a.kind === query.show)
    .filter((a) => !needle || a.name.toLowerCase().includes(needle) || a.email.toLowerCase().includes(needle))
    .filter((a) => query.plan === "all" || (a.pro !== null && PLAN_LABELS[query.plan].includes(a.pro)))
    .filter((a) => {
      if (query.activity === "online") return seenWithin(a, ONLINE_MS, now);
      if (query.activity === "active24h") return seenWithin(a, DAY_MS, now);
      if (query.activity === "never") return a.lastSignInAt === null && a.lastSeenAt === null;
      return true;
    })
    .sort(SORTERS[query.sort]);
  const pageCount = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, query.page), pageCount);
  const rows = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const from = rows.length ? (page - 1) * PAGE_SIZE + 1 : 0;
  return { rows, total: matches.length, page, pageCount, from, to: from ? from + rows.length - 1 : 0 };
}

export const showingLabel = (p: AccountPage): string => (p.total === 0 ? "No accounts match" : `Showing ${p.from}–${p.to} of ${p.total}`);

/**
 * A link to the Accounts tab with `patch` applied. Defaults are left out of the URL. Changing anything but the page (or the open
 * account) goes back to page 1, so a new search or filter never lands on an empty page. The drawer stays open only when the patch
 * names an account: any other link closes it.
 */
export function accountsHref(current: AccountQuery, patch: Partial<AccountQuery> = {}): string {
  const resets = Object.keys(patch).some((k) => k !== "page" && k !== "account");
  const next: AccountQuery = { ...current, ...patch, page: patch.page ?? (resets ? 1 : current.page), account: patch.account ?? "" };
  const params = new URLSearchParams({ tab: "accounts" });
  for (const key of ["show", "plan", "activity", "sort", "q"] as const) {
    const value = String(next[key]).trim();
    if (value && value !== String(DEFAULT_QUERY[key])) params.set(key, value);
  }
  if (next.page > 1) params.set("page", String(next.page));
  if (next.account) params.set("account", next.account);
  return `/platform?${params.toString()}`;
}
