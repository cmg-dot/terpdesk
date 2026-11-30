"use server";

import bcrypt from "bcryptjs";
import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { getServerSession } from "next-auth";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { agencyInterpreters, interpreters, users, verificationTokens } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { authOptions } from "@/lib/auth/options";
import { endSessions } from "@/lib/auth/sessionRevocation";
import { logError } from "@/lib/logError";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { notifyAgencyAdmins } from "@/lib/notifications";
import { hashToken } from "@/lib/timesheetToken";
import { passwordSchema } from "@/lib/validation/password";

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
const chosenSchema = z.object({ password: passwordSchema, confirmPassword: z.string() }).refine((v) => v.password === v.confirmPassword);
const SESSION_COOKIES = ["next-auth.session-token", "__Secure-next-auth.session-token"] as const;

/**
 * After a successful claim the link stays usable for this long. A double click, a retry on a slow connection or a
 * link scanner repeating the request then lands on the same success page instead of "not valid". Replaying it is
 * harmless: the claim is bound to the one account whose email the token was issued to and changes nothing twice.
 */
const REUSE_GRACE_MS = 5 * 60 * 1000;

type ClaimOutcome =
  | { ok: true; userId: string; email: string; name: string; interpreterId: string; firstTime: boolean }
  | { ok: false; reason: "invalid" | "expired" | "unavailable" };

/**
 * Public on purpose: the one-time token in the emailed link is the authorization. It is checked against its
 * stored hash and expires after 24 hours.
 *
 * The first confirmation also sets a new password and ends the login's sessions. An account may have been made for
 * this address by someone who does not own it; once the real owner confirms, that way in is closed.
 *
 * Opening the link (a GET) never touches the token: this runs only when the person presses the confirm button,
 * which submits a POST. Mail scanners that pre-open links therefore cannot use it up.
 *
 * Every check runs before anything is written, and the token is shortened (not deleted) only once the profile is
 * linked, so a failed attempt never costs the person their link.
 */
export async function verifyClaim(formData: FormData): Promise<never> {
  const parsedToken = tokenSchema.safeParse(formData.get("token"));
  if (!parsedToken.success) redirect("/verify-claim?error=invalid");

  // Checked before anything is read, so a typing mistake never costs the person their link.
  const chosen = chosenSchema.safeParse({ password: formData.get("password"), confirmPassword: formData.get("confirmPassword") });
  if (!chosen.success) redirect(`/verify-claim?token=${parsedToken.data}&retry=password`);

  const tokenHash = hashToken(parsedToken.data);
  // Read before the change ends every session, to know whether this browser is signed in as the login being claimed.
  const signedInAs = (await getServerSession(authOptions).catch(() => null))?.user?.id ?? null;
  const passwordHash = await bcrypt.hash(chosen.data.password, 12);

  let outcome: ClaimOutcome;
  try {
    outcome = await db.transaction(async (tx): Promise<ClaimOutcome> => {
      const [token] = await tx.select().from(verificationTokens).where(eq(verificationTokens.token, tokenHash)).limit(1);
      if (!token) return { ok: false, reason: "invalid" };
      if (token.expires.getTime() < Date.now()) return { ok: false, reason: "expired" };

      const [user] = await tx
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(and(eq(users.email, token.identifier), eq(users.role, "interpreter")))
        .limit(1);
      if (!user) return { ok: false, reason: "unavailable" };

      const [profile] = await tx
        .select({ id: interpreters.id, userId: interpreters.userId })
        .from(interpreters)
        .where(eq(sql`lower(${interpreters.email})`, token.identifier))
        .limit(1);
      // Nobody else's profile can be taken over: it must be unclaimed, or already claimed by this very account.
      if (!profile || (profile.userId !== null && profile.userId !== user.id)) return { ok: false, reason: "unavailable" };

      const firstTime = profile.userId === null;
      if (firstTime) {
        const linked = await tx
          .update(interpreters)
          .set({ userId: user.id, name: user.name, updatedAt: new Date() })
          .where(and(eq(interpreters.id, profile.id), isNull(interpreters.userId)))
          .returning({ id: interpreters.id });
        // Lost a race with another request: nothing has been written.
        if (linked.length === 0) return { ok: false, reason: "unavailable" };
        // The link is won: the password chosen now replaces whatever the account had, and every session of it ends.
        await tx.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, user.id));
        await endSessions(tx, user.id, null);
      }

      // Shadow upgrade: every agency that already had this person on its roster now sees the new account. Their
      // existing rows (status included) are kept as they are; only the owner is filled in. No agency is assumed.
      await tx
        .update(agencyInterpreters)
        .set({ userId: user.id, updatedAt: new Date() })
        .where(and(eq(agencyInterpreters.interpreterId, profile.id), isNull(agencyInterpreters.userId)));

      // Retire the link: other links for this address go now, this one after a short grace period.
      await tx
        .delete(verificationTokens)
        .where(and(eq(verificationTokens.identifier, token.identifier), ne(verificationTokens.token, tokenHash)));
      await tx
        .update(verificationTokens)
        .set({ expires: new Date(Math.min(token.expires.getTime(), Date.now() + REUSE_GRACE_MS)) })
        .where(eq(verificationTokens.token, tokenHash));

      return { ok: true, userId: user.id, email: token.identifier, name: user.name, interpreterId: profile.id, firstTime };
    });
  } catch (err) {
    logError("verifyClaim", err);
    redirect("/verify-claim?error=unavailable");
  }

  if (!outcome.ok) redirect(`/verify-claim?error=${outcome.reason}`);

  if (outcome.firstTime) {
    // A new password was just set by the address's owner, so earlier failed sign-ins stop counting (the sign-in lockout reads this
    // action, as after a password reset).
    await writeAuditLog({ userId: outcome.userId, userEmail: outcome.email, action: "password_reset_completed", details: "via=profile_claim" });
    await writeAuditLog({
      userId: outcome.userId,
      userEmail: outcome.email,
      action: "interpreter_profile_claimed",
      details: `interpreterId=${outcome.interpreterId}; verified by email link`,
    });

    // The roster badge comes from the linked login, so the agency now sees a "Registered App User".
    await notifyAgencyAdmins({
      type: "agency",
      href: "/interpreters",
      title: "Profile claimed",
      message: `${(await getInterpreterDisplayName(outcome.interpreterId).catch(() => null)) || outcome.name} confirmed their email and linked an account to the profile you added.`,
    });
    revalidatePath("/interpreters");
  }

  // Their old session cookie no longer counts; drop it so the sign-in page opens instead of bouncing to Home.
  if (outcome.firstTime && signedInAs === outcome.userId) {
    for (const name of SESSION_COOKIES) cookies().set(name, "", { maxAge: 0, path: "/", httpOnly: true, sameSite: "lax", secure: name.startsWith("__Secure-") });
  }
  redirect("/login/interpreter?claimed=true");
}
