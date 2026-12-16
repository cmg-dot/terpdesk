import { desc, eq, gt, isNotNull, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { userPresence } from "@/db/presenceSchema";
import { agencyInbox, auditLogs, interpreters, offers, stateSrnEvents, userMfaDevices, users } from "@/db/schema";
import { interpreterSubscriptions, stripeEvents } from "@/db/subscriptionSchema";
import { logError } from "@/lib/logError";
import type { ProfileRow, Sources, SubscriptionRow, UserRow } from "@/lib/platform/accounts";

/**
 * What the platform panel reads. SERVER ONLY, and every query names its columns: account metadata, times, statuses and counts. Never job
 * content, client records, inbox text or state request numbers (tests/platform/accounts.test.ts scans this folder). A sender is read
 * only as its domain. A table a database does not have yet (user_presence before 0025) reads as empty instead of failing the page.
 */

export async function safely<T>(tag: string, run: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch (err) {
    logError(`platform ${tag}`, err);
    return fallback;
  }
}

const n = sql<number>`count(*)::int`;
const lastDay = (col: typeof agencyInbox.receivedAt | typeof stateSrnEvents.receivedAt) => sql<number>`(count(*) filter (where ${col} > now() - interval '1 day'))::int`;
const weekAgo = () => sql`now() - interval '7 days'`;

export async function loadSources(): Promise<Sources> {
  const [userRows, profileRows, presenceRows, signIns, twoStepRows, subs, offerRows] = await Promise.all([
    safely("users", () => db.select({ id: users.id, name: users.name, email: users.email, role: users.role, createdAt: users.createdAt }).from(users), [] as UserRow[]),
    safely("profiles", () => db.select({ id: interpreters.id, name: interpreters.name, email: interpreters.email, userId: interpreters.userId, createdAt: interpreters.createdAt }).from(interpreters), [] as ProfileRow[]),
    safely("presence", () => db.select({ userId: userPresence.userId, lastSeenAt: userPresence.lastSeenAt }).from(userPresence), [] as { userId: string; lastSeenAt: Date }[]),
    safely(
      "sign-ins",
      () => db.select({ userId: auditLogs.userId, at: max(auditLogs.createdAt) }).from(auditLogs).where(eq(auditLogs.action, "login_success")).groupBy(auditLogs.userId),
      [] as { userId: string | null; at: Date | null }[],
    ),
    safely("2-step", () => db.selectDistinct({ userId: userMfaDevices.userId }).from(userMfaDevices).where(isNotNull(userMfaDevices.confirmedAt)), [] as { userId: string }[]),
    loadSubscriptionRows(),
    safely(
      "offers",
      () => db.select({ interpreterId: offers.interpreterId, offered: n, booked: sql<number>`(count(*) filter (where ${offers.status} = 'accepted'))::int` }).from(offers).groupBy(offers.interpreterId),
      [] as { interpreterId: string; offered: number; booked: number }[],
    ),
  ]);
  return {
    users: userRows,
    profiles: profileRows,
    presence: new Map(presenceRows.map((r) => [r.userId, r.lastSeenAt])),
    lastSignIn: new Map(signIns.filter((r): r is { userId: string; at: Date } => Boolean(r.userId && r.at)).map((r) => [r.userId, r.at])),
    twoStep: new Set(twoStepRows.map((r) => r.userId)),
    subscriptions: new Map(subs.map((s) => [s.interpreterId, s])),
    offers: new Map(offerRows.map((r) => [r.interpreterId, { offered: r.offered, booked: r.booked }])),
  };
}

function loadSubscriptionRows(): Promise<SubscriptionRow[]> {
  return safely(
    "subscriptions",
    () =>
      db
        .select({
          interpreterId: interpreterSubscriptions.interpreterId,
          status: interpreterSubscriptions.stripeStatus,
          cancelAtPeriodEnd: interpreterSubscriptions.cancelAtPeriodEnd,
          currentPeriodEnd: interpreterSubscriptions.currentPeriodEnd,
          pastDueSince: interpreterSubscriptions.pastDueSince,
          updatedAt: interpreterSubscriptions.updatedAt,
        })
        .from(interpreterSubscriptions)
        .orderBy(desc(interpreterSubscriptions.updatedAt)),
    [],
  );
}

export const loadLastInboundAt = (): Promise<Date | null> =>
  safely("last inbound", async () => (await db.select({ at: max(agencyInbox.receivedAt) }).from(agencyInbox))[0]?.at ?? null, null);

export interface CountRow { label: string; day: number; week: number }
export interface Health {
  inboundByOutcome: CountRow[];
  inboundByKind: CountRow[];
  senderDomains: { domain: string; week: number }[];
  lastInboundAt: Date | null;
  lastProcessedAt: Date | null;
  stateNotices: { label: string; week: number; unverified: number }[];
  stripeLastEventAt: Date | null;
  stripeWeek: number;
  stripeTypes: { type: string; week: number }[];
}

export async function loadHealth(): Promise<Health> {
  const recent = gt(agencyInbox.receivedAt, weekAgo());
  const [byOutcome, byKind, domains, times, state, stripe, types] = await Promise.all([
    safely("inbound outcome", () => db.select({ label: sql<string>`coalesce(${agencyInbox.outcome}, 'not_recognised')`, day: lastDay(agencyInbox.receivedAt), week: n }).from(agencyInbox).where(recent).groupBy(sql`1`).orderBy(sql`3 desc`), [] as CountRow[]),
    safely("inbound kind", () => db.select({ label: sql<string>`coalesce(${agencyInbox.kind}, 'not_recognised')`, day: lastDay(agencyInbox.receivedAt), week: n }).from(agencyInbox).where(recent).groupBy(sql`1`).orderBy(sql`3 desc`), [] as CountRow[]),
    safely("sender domains", () => db.select({ domain: sql<string>`split_part(lower(${agencyInbox.senderEmail}), '@', 2)`, week: n }).from(agencyInbox).where(recent).groupBy(sql`1`).orderBy(sql`2 desc`).limit(8), [] as { domain: string; week: number }[]),
    safely("inbound times", async () => (await db.select({ received: max(agencyInbox.receivedAt), processed: max(agencyInbox.processedAt) }).from(agencyInbox))[0], { received: null, processed: null } as { received: Date | null; processed: Date | null }),
    safely(
      "state notices",
      () => db.select({ label: stateSrnEvents.kind, week: n, unverified: sql<number>`(count(*) filter (where not ${stateSrnEvents.authenticated}))::int` }).from(stateSrnEvents).where(gt(stateSrnEvents.receivedAt, weekAgo())).groupBy(stateSrnEvents.kind).orderBy(sql`2 desc`),
      [] as { label: string; week: number; unverified: number }[],
    ),
    safely("stripe events", async () => (await db.select({ last: max(stripeEvents.receivedAt), week: sql<number>`(count(*) filter (where ${stripeEvents.receivedAt} > now() - interval '7 days'))::int` }).from(stripeEvents))[0], { last: null, week: 0 } as { last: Date | null; week: number }),
    // The type column arrives with 0025; before that this reads as an empty list.
    safely("stripe types", () => db.select({ type: sql<string>`coalesce(${stripeEvents.eventType}, 'not_labelled')`, week: n }).from(stripeEvents).where(gt(stripeEvents.receivedAt, weekAgo())).groupBy(sql`1`).orderBy(sql`2 desc`), [] as { type: string; week: number }[]),
  ]);
  return {
    inboundByOutcome: byOutcome,
    inboundByKind: byKind,
    senderDomains: domains,
    lastInboundAt: times?.received ?? null,
    lastProcessedAt: times?.processed ?? null,
    stateNotices: state,
    stripeLastEventAt: stripe?.last ?? null,
    stripeWeek: stripe?.week ?? 0,
    stripeTypes: types,
  };
}

/** The Subscriptions tab: each subscription with the interpreter it belongs to (name and sign-in email only). */
export async function loadSubscriptions(): Promise<(SubscriptionRow & { name: string; email: string })[]> {
  const [subs, people] = await Promise.all([loadSubscriptionRows(), safely("subscribers", () => db.select({ id: interpreters.id, name: interpreters.name, email: interpreters.email }).from(interpreters), [] as { id: string; name: string; email: string }[])]);
  const byId = new Map(people.map((p) => [p.id, p]));
  return subs.map((s) => ({ ...s, name: byId.get(s.interpreterId)?.name ?? "Unknown", email: byId.get(s.interpreterId)?.email ?? "" }));
}
