import { randomBytes } from "crypto";
import { and, count, eq, gt, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { agencyInterpreters, auditLogs, interpreters, users } from "@/db/schema";
import { interpreterSignups } from "@/db/signupSchema";
import { DEFAULT_AGENCY_ID, DEFAULT_AGENCY_NAME } from "@/lib/agency";
import { writeAuditLog } from "@/lib/audit";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { getBaseUrl } from "@/lib/baseUrl";
import { logError } from "@/lib/logError";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";
import { canSendAccountEmail } from "@/lib/signup/emails";
import { INVITE_IP_HASH } from "@/lib/signup/throttle";
import type { SignupMailer } from "@/lib/signup/emails";
import { hashToken } from "@/lib/timesheetToken";

/**
 * Inviting a shadow profile on the roster to the portal. An invitation is a verified sign-up waiting to be confirmed: a row in
 * interpreter_signups and an emailed link to the same confirm page, which creates the login and links this profile (complete.ts). Nothing
 * is created here, so a mistyped address gives nobody an account. The answer is the same whether or not the address already has a login
 * (that person gets the existing "you already have an account" email instead). SERVER ONLY.
 */

export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Marks invitation rows; readSignupCounts leaves them out, so invitations never use up a real visitor's sign-up limits. */
export { INVITE_IP_HASH };
const COOLDOWN_MS = 2 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY_MAX = 5;

export type RosterInviteResult = { success: true; message: string } | { success: false; error: string };
export interface InviteTarget {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  userId: string | null;
}
interface Deps {
  now: Date;
  mailer: SignupMailer;
}
type Executor = Pick<typeof db, "delete">;

/** One invitation every two minutes and five a day, per interpreter. Pure. */
export function inviteThrottle(recent: number, today: number): "ok" | "cooldown" | "daily" {
  if (recent >= 1) return "cooldown";
  if (today >= DAILY_MAX) return "daily";
  return "ok";
}

/** Removes every pending sign-up or invitation link for an address (an agency corrected a mistyped email). */
export async function forgetInvitesFor(exec: Executor, email: string): Promise<void> {
  await exec.delete(interpreterSignups).where(eq(interpreterSignups.email, email.trim().toLowerCase()));
}

async function sentSince(interpreterId: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, "roster_invite_sent"), eq(auditLogs.details, `interpreterId=${interpreterId}`), gt(auditLogs.createdAt, since)));
  return Number(row?.total ?? 0);
}

/** Who sent an invitation: a staff member, or null when the app sent it itself (a reset request from a shadow profile). */
type InviteActor = { id: string; email: string | null } | null;

/** Invites someone the caller has just put on (or read from) the roster. */
export async function inviteRosterMember(person: InviteTarget, actor: InviteActor, deps: Deps): Promise<RosterInviteResult> {
  const email = person.email.trim().toLowerCase();
  if (person.userId) return { success: false, error: "They already have portal access." };
  if (isPlaceholderEmail(email)) return { success: false, error: "Add their email address first." };
  if (!canSendAccountEmail()) return { success: false, error: "Invitations can't be sent right now." };

  try {
    const pace = inviteThrottle(
      await sentSince(person.id, new Date(deps.now.getTime() - COOLDOWN_MS)),
      await sentSince(person.id, new Date(deps.now.getTime() - DAY_MS)),
    );
    if (pace === "cooldown") return { success: false, error: "An invitation was just sent. Try again in a couple of minutes." };
    if (pace === "daily") return { success: false, error: "They have had five invitations today. Try again tomorrow." };

    const [login] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
    try {
      if (login) {
        await deps.mailer.haveAccount(email);
      } else {
        const token = randomBytes(32).toString("hex");
        const tokenHash = hashToken(token);
        await db.insert(interpreterSignups).values({
          email,
          name: person.name.trim().slice(0, 100),
          phone: (person.phone ?? "").trim().slice(0, 20),
          tokenHash,
          expiresAt: new Date(deps.now.getTime() + INVITE_TTL_MS),
          ipHash: INVITE_IP_HASH,
          createdAt: deps.now,
        });
        try {
          await deps.mailer.invite(email, `${getBaseUrl()}/signup/interpreter/confirm?token=${token}`, DEFAULT_AGENCY_NAME);
        } catch (err) {
          // Not sent: only this row goes, so an earlier invitation that did arrive keeps working.
          await db.delete(interpreterSignups).where(eq(interpreterSignups.tokenHash, tokenHash));
          throw err;
        }
        // Sent: the newest invitation replaces earlier ones. A sign-up link the person asked for themselves is left alone.
        await db
          .delete(interpreterSignups)
          .where(and(eq(interpreterSignups.email, email), eq(interpreterSignups.ipHash, INVITE_IP_HASH), ne(interpreterSignups.tokenHash, tokenHash)));
      }
    } catch (err) {
      logError("rosterInvite send", err);
      return { success: false, error: "We could not send the invitation. Try again." };
    }

    // `details` stays exactly `interpreterId=...`: the pace above counts invitations by it.
    await writeAuditLog({ userId: actor?.id ?? null, userEmail: actor?.email ?? null, action: "roster_invite_sent", details: `interpreterId=${person.id}` });
    return { success: true, message: `Invitation sent to ${email}.` };
  } catch (err) {
    if (isMissingTable(err)) return { success: false, error: "Invitations aren't available yet." };
    logError("rosterInvite", err);
    return { success: false, error: "We could not send the invitation. Try again." };
  }
}

/** "Resend invite" on a roster card: reads the person from this agency's approved roster (never by id alone), then invites them. */
export async function sendRosterInvite(interpreterId: string, actor: { id: string; email: string | null }, deps: Deps): Promise<RosterInviteResult> {
  try {
    const [person] = await db
      .select({ id: interpreters.id, name: interpreters.name, email: interpreters.email, phone: interpreters.phone, userId: interpreters.userId })
      .from(interpreters)
      .innerJoin(agencyInterpreters, eq(agencyInterpreters.interpreterId, interpreters.id))
      .where(and(eq(interpreters.id, interpreterId), eq(agencyInterpreters.agencyId, DEFAULT_AGENCY_ID), eq(agencyInterpreters.status, "approved")))
      .limit(1);
    if (!person) return { success: false, error: "That interpreter isn't on your roster." };
    return await inviteRosterMember(person, actor, deps);
  } catch (err) {
    logError("sendRosterInvite", err);
    return { success: false, error: "We could not send the invitation. Try again." };
  }
}

/**
 * A password reset asked for by an address that has no login (lib passwordReset): when a shadow profile on this agency's approved roster
 * has that address, it gets the same invitation staff send ("Resend invite"), with the same pace and checks, and no staff sender. The
 * caller answers the form the same way whatever this returns. "none": no such profile; "sent" / "not_sent": what the invitation did.
 */
export async function inviteForResetRequest(email: string, deps: Deps): Promise<"none" | "sent" | "not_sent"> {
  const [person] = await db
    .select({ id: interpreters.id, name: interpreters.name, email: interpreters.email, phone: interpreters.phone, userId: interpreters.userId })
    .from(interpreters)
    .innerJoin(agencyInterpreters, eq(agencyInterpreters.interpreterId, interpreters.id))
    .where(and(sql`lower(${interpreters.email}) = ${email}`, isNull(interpreters.userId), eq(agencyInterpreters.agencyId, DEFAULT_AGENCY_ID), eq(agencyInterpreters.status, "approved")))
    .orderBy(interpreters.createdAt)
    .limit(1);
  if (!person) return "none";
  return (await inviteRosterMember(person, null, deps)).success ? "sent" : "not_sent";
}
