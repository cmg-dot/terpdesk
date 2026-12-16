import { and, desc, eq, inArray, isNotNull, isNull, max, sql } from "drizzle-orm";
import { db } from "@/db";
import { userPresence } from "@/db/presenceSchema";
import { agencyInbox, agencyInterpreters, auditLogs, interpreters, offers, requests, timesheets, userMfaDevices, users } from "@/db/schema";
import { agencyJoinCodes } from "@/db/signupSchema";
import { interpreterSubscriptions } from "@/db/subscriptionSchema";
import { DEFAULT_AGENCY_ID, DEFAULT_AGENCY_NAME } from "@/lib/agency";
import { buildAccountDetail, buildAgencies, summarizeAccess } from "@/lib/platform/details";
import type { AccountDetail, AgencyRow, RawAccountDetail } from "@/lib/platform/details";
import { safely } from "@/lib/platform/queries";

/**
 * The account drawer, the Agencies tab and the access log. SERVER ONLY; every query names its columns. Jobs and timesheets are only
 * COUNTED (by status and date), never read (tests/platform/accounts.test.ts holds this folder to that).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const n = sql<number>`count(*)::int`;
const agencyName = (id: string) => (id === DEFAULT_AGENCY_ID ? DEFAULT_AGENCY_NAME : id);

/** One account for the drawer, by its key: a login's id, or an email-only profile's id. Null when there is no such account. */
export async function loadAccountDetail(key: string): Promise<AccountDetail | null> {
  if (!UUID.test(key)) return null;
  return safely(
    "account detail",
    async () => {
      const [user] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, createdAt: users.createdAt }).from(users).where(eq(users.id, key)).limit(1);
      const profileFields = { id: interpreters.id, name: interpreters.name, email: interpreters.email, createdAt: interpreters.createdAt };
      const [profile] = user
        ? user.role === "interpreter"
          ? await db.select(profileFields).from(interpreters).where(eq(interpreters.userId, key)).limit(1)
          : []
        : await db.select(profileFields).from(interpreters).where(and(eq(interpreters.id, key), isNull(interpreters.userId))).limit(1);
      if (!user && !profile) return null;
      const kind: RawAccountDetail["kind"] = user ? (user.role === "agency" ? "agency" : "registered") : "email_only";
      const pid = profile?.id;

      const [signIn, seen, twoStep, roster, jobRow, completed, sub] = await Promise.all([
        user ? safely("detail sign-in", async () => (await db.select({ at: max(auditLogs.createdAt) }).from(auditLogs).where(and(eq(auditLogs.action, "login_success"), eq(auditLogs.userId, key))))[0]?.at ?? null, null) : null,
        user ? safely("detail presence", async () => (await db.select({ at: userPresence.lastSeenAt }).from(userPresence).where(eq(userPresence.userId, key)).limit(1))[0]?.at ?? null, null) : null,
        user ? safely("detail 2-step", async () => (await db.select({ c: n }).from(userMfaDevices).where(and(eq(userMfaDevices.userId, key), isNotNull(userMfaDevices.confirmedAt))))[0]?.c > 0, false) : null,
        pid ? safely("detail roster", () => db.select({ agencyId: agencyInterpreters.agencyId, status: agencyInterpreters.status, isActive: agencyInterpreters.isActive }).from(agencyInterpreters).where(eq(agencyInterpreters.interpreterId, pid)), []) : [],
        pid ? safely("detail offers", async () => (await db.select({ offered: n, booked: sql<number>`(count(*) filter (where ${offers.status} = 'accepted'))::int` }).from(offers).where(eq(offers.interpreterId, pid)))[0], { offered: 0, booked: 0 }) : null,
        pid ? safely("detail completed", async () => (await db.select({ c: n }).from(timesheets).where(and(eq(timesheets.interpreterId, pid), inArray(timesheets.status, ["submitted", "approved"]))))[0]?.c ?? 0, 0) : 0,
        pid && kind === "registered"
          ? safely(
              "detail subscription",
              async () =>
                (
                  await db
                    .select({ status: interpreterSubscriptions.stripeStatus, cancelAtPeriodEnd: interpreterSubscriptions.cancelAtPeriodEnd, currentPeriodEnd: interpreterSubscriptions.currentPeriodEnd, stripeCustomerId: interpreterSubscriptions.stripeCustomerId })
                    .from(interpreterSubscriptions)
                    .where(eq(interpreterSubscriptions.interpreterId, pid))
                    .limit(1)
                )[0] ?? null,
              null,
            )
          : null,
      ]);

      return buildAccountDetail(
        {
          key,
          kind,
          name: user?.name ?? profile!.name,
          email: user?.email ?? profile!.email,
          createdAt: user?.createdAt ?? profile!.createdAt,
          lastSignInAt: signIn,
          lastSeenAt: seen,
          twoStep,
          roster,
          jobs: kind === "agency" ? null : { offered: jobRow?.offered ?? 0, booked: jobRow?.booked ?? 0, completed },
          subscription: sub,
        },
        agencyName,
      );
    },
    null,
  );
}

/** The Agencies tab. The join code is read only as "is there a live one, and until when": never its hash or its hint. */
export async function loadAgencies(): Promise<AgencyRow[]> {
  const [roster, joinCodes, jobs, lastInbound] = await Promise.all([
    safely("agency roster", () => db.select({ agencyId: agencyInterpreters.agencyId, status: agencyInterpreters.status, isActive: agencyInterpreters.isActive, n }).from(agencyInterpreters).groupBy(agencyInterpreters.agencyId, agencyInterpreters.status, agencyInterpreters.isActive), []),
    safely("agency join codes", () => db.select({ agencyId: agencyJoinCodes.agencyId, expiresAt: agencyJoinCodes.expiresAt }).from(agencyJoinCodes).where(isNull(agencyJoinCodes.revokedAt)), []),
    safely("agency jobs", async () => (await db.select({ total: n, last30: sql<number>`(count(*) filter (where ${requests.createdAt} > now() - interval '30 days'))::int` }).from(requests))[0] ?? { total: 0, last30: 0 }, { total: 0, last30: 0 }),
    safely("agency inbound", () => db.select({ agencyId: agencyInbox.agencyId, at: max(agencyInbox.receivedAt) }).from(agencyInbox).groupBy(agencyInbox.agencyId), []),
  ]);
  return buildAgencies({ roster, joinCodes, jobs, lastInbound }, { id: DEFAULT_AGENCY_ID, name: DEFAULT_AGENCY_NAME }, new Date());
}

export interface AccessLogRow {
  email: string | null;
  at: Date;
  summary: string;
}

/** The latest 20 views of /platform: who, when and what they looked at, in words (never a typed search). */
export async function loadAccessLog(): Promise<AccessLogRow[]> {
  const rows = await safely(
    "access log",
    () =>
      db
        .select({ email: auditLogs.userEmail, at: auditLogs.createdAt, details: auditLogs.details })
        .from(auditLogs)
        .where(eq(auditLogs.action, "platform_viewed"))
        .orderBy(desc(auditLogs.createdAt))
        .limit(20),
    [] as { email: string | null; at: Date; details: string | null }[],
  );
  return rows.map((r) => ({ email: r.email, at: r.at, summary: summarizeAccess(r.details) }));
}
