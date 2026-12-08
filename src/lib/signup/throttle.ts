import { createHash, createHmac } from "node:crypto";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { db } from "@/db";
import { interpreterSignups } from "@/db/signupSchema";
import { getAuthSecret } from "@/lib/auth/secret";

/**
 * How often sign-up may be asked for. Every accepted request is one row in interpreter_signups, so all limits count from that table.
 * The address limit answers like success (it must not reveal anything); the IP limit and the daily cap say so, because they do not
 * depend on the address. SERVER ONLY.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const EMAIL_COOLDOWN = 2 * MINUTE;
const EMAIL_PER_HOUR = 5;
const IP_PER_HOUR = 10;
const IP_PER_DAY = 30;
const DEFAULT_DAILY_CAP = 200;

/**
 * Stands in for the caller's address on agency invitation rows (src/lib/rosterInvite.ts). Those rows are left out of every count below,
 * so an agency inviting its roster never uses up the public daily cap or a person's own sign-up allowance.
 */
export const INVITE_IP_HASH = createHash("sha256").update("agency-invite").digest("hex");

export interface SignupCounts {
  emailRecent: number;
  emailHour: number;
  ipHour: number;
  ipDay: number;
  allDay: number;
}
export type ThrottleDecision = "ok" | "email" | "ip" | "busy";

export const dailyCap = (): number => {
  const set = Number(process.env.SIGNUP_DAILY_CAP);
  return Number.isInteger(set) && set > 0 ? set : DEFAULT_DAILY_CAP;
};

export function decideThrottle(c: SignupCounts, cap: number): ThrottleDecision {
  if (c.ipHour >= IP_PER_HOUR || c.ipDay >= IP_PER_DAY) return "ip";
  if (c.allDay >= cap) return "busy";
  if (c.emailRecent >= 1 || c.emailHour >= EMAIL_PER_HOUR) return "email";
  return "ok";
}

/** The five counts in one query over the last day's rows. */
export async function readSignupCounts(email: string, ipHash: string, now: Date): Promise<SignupCounts> {
  const since = (ms: number) => gt(interpreterSignups.createdAt, new Date(now.getTime() - ms));
  const counted = (condition: SQL | undefined) => sql<number>`count(*) filter (where ${condition})`;
  const mine = eq(interpreterSignups.email, email);
  const here = eq(interpreterSignups.ipHash, ipHash);
  const [row] = await db
    .select({
      emailRecent: counted(and(mine, since(EMAIL_COOLDOWN))),
      emailHour: counted(and(mine, since(HOUR))),
      ipHour: counted(and(here, since(HOUR))),
      ipDay: counted(and(here, since(DAY))),
      allDay: sql<number>`count(*)`,
    })
    .from(interpreterSignups)
    .where(and(since(DAY), ne(interpreterSignups.ipHash, INVITE_IP_HASH)));
  const n = (value: unknown) => Number(value ?? 0);
  return { emailRecent: n(row?.emailRecent), emailHour: n(row?.emailHour), ipHour: n(row?.ipHour), ipDay: n(row?.ipDay), allDay: n(row?.allDay) };
}

/** The caller's address as the hosting proxy reports it. The host must overwrite these headers, or a caller could choose their own. */
export function clientIp(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim();
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (real || forwarded || "unknown").slice(0, 100);
}

/** Only this keyed hash is stored, never the address. */
export const hashIp = (ip: string): string => createHmac("sha256", getAuthSecret() as string).update(ip).digest("hex");
