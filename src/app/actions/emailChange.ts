"use server";

import { and, count, eq, gt, inArray, sql } from "drizzle-orm";
import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { agencyInterpreters, auditLogs, interpreters, users, verificationTokens } from "@/db/schema";
import { DEFAULT_AGENCY_ID, DEFAULT_AGENCY_NAME } from "@/lib/agency";
import { writeAuditLog } from "@/lib/audit";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { authOptions } from "@/lib/auth/options";
import { endSessions } from "@/lib/auth/sessionRevocation";
import { getBaseUrl } from "@/lib/baseUrl";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { clearEmailChangeTokens, consumeEmailChangeToken, dropEmailChangeToken, issueEmailChangeToken, retireOtherEmailChangeTokens } from "@/lib/emailChange";
import { emailChangeMailer, maskEmail } from "@/lib/emailChangeEmails";
import { logError } from "@/lib/logError";
import { notifyAgencyAdmins } from "@/lib/notifications";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";
import { canSendAccountEmail } from "@/lib/signup/emails";

/**
 * An agency-requested change of a registered interpreter's sign-in email, in two hops (src/lib/emailChange.ts):
 *   1. requestInterpreterEmailChange (agency staff): emails an approve link to the interpreter's CURRENT address.
 *   2. approveEmailChange (public; the link is the authority): emails a confirm link to the NEW address.
 *   3. confirmEmailChange (public; the link is the authority): changes users.email and interpreters.email together, ends every session,
 *      removes the old address's reset and claim links, then tells the old address.
 * The agency never controls the sign-in on its own: the interpreter approves, and the new mailbox proves itself. The new address is
 * checked free at every step and once more inside the final transaction. Audit details carry ids only.
 */

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;
export type RequestEmailChangeResult = { success: true; message: string } | { success: false; error: string; fieldError?: string };

const COOLDOWN_MS = 2 * 60 * 1000;
const FIX = "Please fix the email.";
const SESSION_COOKIES = ["next-auth.session-token", "__Secure-next-auth.session-token"] as const;
const requestSchema = z.object({ interpreterId: z.string().uuid(), newEmail: z.string().trim().toLowerCase().email().max(255) });

const pgCode = (err: unknown): string | undefined => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** Whether anyone other than this login holds the address, as a sign-in or as an interpreter profile. */
async function addressTaken(exec: Exec, newEmail: string, userId: string): Promise<boolean> {
  const logins = await exec.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${newEmail}`);
  if (logins.some((l) => l.id !== userId)) return true;
  const profiles = await exec.select({ id: interpreters.id, userId: interpreters.userId }).from(interpreters).where(sql`lower(${interpreters.email}) = ${newEmail}`);
  return profiles.some((p) => p.userId !== userId);
}

async function interpreterLogin(exec: Exec, userId: string): Promise<{ id: string; email: string } | null> {
  const [login] = await exec.select({ id: users.id, email: users.email, role: users.role }).from(users).where(eq(users.id, userId)).limit(1);
  return login && login.role === "interpreter" ? { id: login.id, email: login.email } : null;
}

export async function requestInterpreterEmailChange(input: { interpreterId: string; newEmail: string }): Promise<RequestEmailChangeResult> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = requestSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: FIX, fieldError: "Enter a valid email address." };
  const { interpreterId, newEmail } = parsed.data;

  try {
    const [person] = await db
      .select({ id: interpreters.id, userId: interpreters.userId, email: interpreters.email })
      .from(interpreters)
      .innerJoin(agencyInterpreters, eq(agencyInterpreters.interpreterId, interpreters.id))
      .where(and(eq(interpreters.id, interpreterId), eq(agencyInterpreters.agencyId, DEFAULT_AGENCY_ID), eq(agencyInterpreters.status, "approved")))
      .limit(1);
    if (!person) return { success: false, error: "That interpreter isn't on your roster." };
    const login = person.userId ? await interpreterLogin(db, person.userId) : null;
    if (!login) return { success: false, error: "They don't have a sign-in yet. Edit their email directly." };

    if (newEmail === login.email.toLowerCase()) return { success: false, error: FIX, fieldError: "That's already their email." };
    if (isPlaceholderEmail(newEmail)) return { success: false, error: FIX, fieldError: "Enter a real email address." };
    if (await addressTaken(db, newEmail, login.id)) return { success: false, error: FIX, fieldError: "That address can't be used. Choose another." };

    const [recent] = await db
      .select({ total: count() })
      .from(auditLogs)
      .where(and(eq(auditLogs.action, "email_change_requested"), eq(auditLogs.details, `interpreterId=${interpreterId}`), gt(auditLogs.createdAt, new Date(Date.now() - COOLDOWN_MS))));
    if (Number(recent?.total ?? 0) > 0) return { success: false, error: "A request was just sent. Try again in a couple of minutes." };
    if (!canSendAccountEmail()) return { success: false, error: "Email changes can't be requested right now." };

    const raw = await issueEmailChangeToken("approve", login.id, newEmail);
    try {
      await emailChangeMailer.approve(login.email, `${getBaseUrl()}/email-change/approve?token=${raw}`, newEmail, DEFAULT_AGENCY_NAME);
    } catch (err) {
      logError("emailChange approve send", err);
      await dropEmailChangeToken(raw);
      return { success: false, error: "We could not send the request. Try again." };
    }
    await retireOtherEmailChangeTokens(login.id, raw);

    await writeAuditLog({ userId: session.user.id, userEmail: session.user.email ?? null, action: "email_change_requested", details: `interpreterId=${interpreterId}` });
    revalidatePath(`/interpreters/${interpreterId}`);
    return { success: true, message: "Request sent. They approve it from their current email, then confirm the new address." };
  } catch (err) {
    logError("requestInterpreterEmailChange", err);
    return { success: false, error: "We could not start that change. Please try again." };
  }
}

/** The approve button on /email-change/approve. Public: the link is the authority. Spends the approve link, sends the confirm link. */
export async function approveEmailChange(formData: FormData): Promise<never> {
  const token = String(formData.get("token") ?? "");
  let outcome: { userId: string; newEmail: string } | "invalid" | "expired" | "taken";
  try {
    outcome = await db.transaction(async (tx) => {
      const link = await consumeEmailChangeToken(tx, "approve", token);
      if ("problem" in link) return link.problem;
      const login = await interpreterLogin(tx, link.userId);
      if (!login) return "invalid";
      if (await addressTaken(tx, link.newEmail, login.id)) return "taken";
      return link;
    });
  } catch (err) {
    logError("approveEmailChange", err);
    outcome = "invalid";
  }
  if (typeof outcome === "string") redirect(`/email-change/approve?error=${outcome}`);

  const raw = await issueEmailChangeToken("confirm", outcome.userId, outcome.newEmail);
  let sentOk = true;
  try {
    await emailChangeMailer.confirm(outcome.newEmail, `${getBaseUrl()}/email-change/confirm?token=${raw}`);
  } catch (err) {
    logError("emailChange confirm send", err);
    await dropEmailChangeToken(raw);
    sentOk = false;
  }
  if (!sentOk) redirect("/email-change/approve?error=send");
  await retireOtherEmailChangeTokens(outcome.userId, raw);
  await writeAuditLog({ userId: outcome.userId, userEmail: null, action: "email_change_approved", details: `userId=${outcome.userId}` });
  redirect("/email-change/approve?sent=1");
}

type Changed = { userId: string; oldEmail: string; newEmail: string; profileId: string | null };

/** The confirm button on /email-change/confirm. Public: the link is the authority. Makes the change. */
export async function confirmEmailChange(formData: FormData): Promise<never> {
  const token = String(formData.get("token") ?? "");
  // Read before the change ends every session, to know whether this browser is signed in as the login being changed.
  const signedInAs = (await getServerSession(authOptions).catch(() => null))?.user?.id ?? null;

  let outcome: Changed | "invalid" | "expired" | "taken";
  try {
    outcome = await db.transaction(async (tx): Promise<Changed | "invalid" | "expired" | "taken"> => {
      const link = await consumeEmailChangeToken(tx, "confirm", token);
      if ("problem" in link) return link.problem;
      const login = await interpreterLogin(tx, link.userId);
      if (!login) return "invalid";
      if (await addressTaken(tx, link.newEmail, login.id)) return "taken";
      const oldEmail = login.email.toLowerCase();
      const [profile] = await tx.select({ id: interpreters.id }).from(interpreters).where(eq(interpreters.userId, login.id)).limit(1);

      await tx.update(users).set({ email: link.newEmail, updatedAt: new Date() }).where(eq(users.id, login.id)).returning({ id: users.id });
      if (profile) await tx.update(interpreters).set({ email: link.newEmail, updatedAt: new Date() }).where(eq(interpreters.id, profile.id));
      await endSessions(tx, login.id, null);
      await clearEmailChangeTokens(tx, login.id);
      // A reset or claim link sent to the old address must not outlive the change.
      await tx.delete(verificationTokens).where(inArray(verificationTokens.identifier, [`password-reset:${oldEmail}`, oldEmail]));
      return { userId: login.id, oldEmail, newEmail: link.newEmail, profileId: profile?.id ?? null };
    });
  } catch (err) {
    if (pgCode(err) === "23505") outcome = "taken";
    else {
      logError("confirmEmailChange", err);
      outcome = "invalid";
    }
  }
  if (typeof outcome === "string") redirect(`/email-change/confirm?error=${outcome}`);

  const done = outcome;
  await writeAuditLog({ userId: done.userId, userEmail: done.newEmail, action: "interpreter_email_changed", details: `userId=${done.userId}${done.profileId ? `; interpreterId=${done.profileId}` : ""}` });
  // Failed sign-ins recorded against the new address before it was theirs must not lock its new owner out.
  await writeAuditLog({ userId: done.userId, userEmail: done.newEmail, action: "password_reset_completed", details: "via=email_change" });
  try {
    await emailChangeMailer.changed(done.oldEmail, maskEmail(done.newEmail));
  } catch (err) {
    // Best effort: the change stands (the audit log is the record).
    logError("emailChange notice", err);
  }
  const name = done.profileId ? await getInterpreterDisplayName(done.profileId).catch(() => null) : null;
  await notifyAgencyAdmins({
    type: "agency",
    href: done.profileId ? `/interpreters/${done.profileId}` : "/interpreters",
    title: "Email change confirmed",
    message: `${name || "An interpreter"} confirmed their new sign-in email.`,
  });
  if (done.profileId) revalidatePath(`/interpreters/${done.profileId}`);

  if (signedInAs === done.userId) {
    for (const cookie of SESSION_COOKIES) cookies().set(cookie, "", { maxAge: 0, path: "/", httpOnly: true, sameSite: "lax", secure: cookie.startsWith("__Secure-") });
  }
  redirect("/login/interpreter?emailChanged=true");
}
