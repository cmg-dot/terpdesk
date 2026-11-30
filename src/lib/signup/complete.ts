import bcrypt from "bcryptjs";
import { and, eq, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { agencyInterpreters, interpreters, users } from "@/db/schema";
import { interpreterSignups, userTermsAcceptances } from "@/db/signupSchema";
import { writeAuditLog } from "@/lib/audit";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { termsAndConditions } from "@/lib/legal/termsAndConditions";
import { logError } from "@/lib/logError";
import { notifyAgencyAdmins } from "@/lib/notifications";
import { SIGNUP_NOT_READY } from "@/lib/signup/request";
import { hashToken } from "@/lib/timesheetToken";
import { completeSignupSchema } from "@/lib/validation/signup";
import type { CompleteSignupInput } from "@/lib/validation/signup";

/**
 * Confirming a sign-up: the only moment a login or a profile link comes into being, and only for someone who received the emailed
 * link. Everything happens in one transaction; any refusal rolls all of it back. Nobody is signed in here: sign-in stays the one
 * way to a session. SERVER ONLY.
 */

export type CompleteSignupResult =
  | { success: true }
  | { success: false; error: string; fieldErrors?: Partial<Record<keyof CompleteSignupInput, string>>; problem?: "invalid" | "expired" };
export type PendingSignup = { email: string; name: string; phone: string } | { problem: "invalid" | "expired" | "unavailable" };

const TOKEN_SHAPE = /^[a-f0-9]{64}$/;
const HAS_ACCOUNT = "You already have an account. Sign in or reset your password.";
const ELSEWHERE = "This profile is already linked to another account. Contact your agency.";
const LINK_PROBLEMS = {
  invalid: "This link is not valid. It may already have been used. Sign up again below.",
  expired: "This link has expired. Sign up again below.",
} as const;
const FAILED = "We could not create your account. Please try again.";

class Refused extends Error {
  constructor(message: string, readonly problem?: "invalid" | "expired") {
    super(message);
  }
}

const pgCode = (err: unknown): string | undefined => {
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** What the confirm page shows. Read only: opening the link (or a mail scanner doing so) never uses it up. */
export async function readPendingSignup(token: string): Promise<PendingSignup> {
  if (!TOKEN_SHAPE.test(token)) return { problem: "invalid" };
  try {
    const [row] = await db
      .select({ email: interpreterSignups.email, name: interpreterSignups.name, phone: interpreterSignups.phone, expiresAt: interpreterSignups.expiresAt })
      .from(interpreterSignups)
      .where(eq(interpreterSignups.tokenHash, hashToken(token)))
      .limit(1);
    if (!row) return { problem: "invalid" };
    if (!row.expiresAt || row.expiresAt.getTime() < Date.now()) return { problem: "expired" };
    return { email: row.email, name: row.name, phone: row.phone };
  } catch (err) {
    if (!isMissingTable(err)) logError("readPendingSignup", err);
    return { problem: "unavailable" };
  }
}

export async function completeSignup(input: unknown): Promise<CompleteSignupResult> {
  const parsed = completeSignupSchema.safeParse(input);
  if (!parsed.success) {
    if (parsed.error.issues.some((issue) => issue.path[0] === "token")) return { success: false, error: LINK_PROBLEMS.invalid, problem: "invalid" };
    const fieldErrors: Partial<Record<keyof CompleteSignupInput, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] as keyof CompleteSignupInput;
      if (!fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return { success: false, error: "Please fix the highlighted fields.", fieldErrors };
  }
  const { token, name, phone, password } = parsed.data;

  try {
    // Hashed before the transaction, so the rows are held only briefly.
    const passwordHash = await bcrypt.hash(password, 12);
    const done = await db.transaction(async (tx) => {
      const [pending] = await tx.delete(interpreterSignups).where(eq(interpreterSignups.tokenHash, hashToken(token))).returning();
      if (!pending) throw new Refused(LINK_PROBLEMS.invalid, "invalid");
      if (!pending.expiresAt || pending.expiresAt.getTime() < Date.now()) throw new Refused(LINK_PROBLEMS.expired, "expired");
      const { email } = pending;
      await tx.delete(interpreterSignups).where(eq(interpreterSignups.email, email));

      const [login] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
      if (login) throw new Refused(HAS_ACCOUNT);
      const [created] = await tx.insert(users).values({ email, passwordHash, name, role: "interpreter", accountStatus: "approved" }).returning({ id: users.id });

      const [profile] = await tx.select({ id: interpreters.id, userId: interpreters.userId }).from(interpreters).where(sql`lower(${interpreters.email}) = ${email}`).limit(1);
      if (profile?.userId) throw new Refused(ELSEWHERE);
      let interpreterId: string;
      if (profile) {
        // The address is proven, so the profile an agency made for it is theirs: linked only while it is still unclaimed.
        const linked = await tx
          .update(interpreters)
          .set({ userId: created.id, name, updatedAt: new Date() })
          .where(and(eq(interpreters.id, profile.id), isNull(interpreters.userId)))
          .returning({ id: interpreters.id });
        if (linked.length === 0) throw new Refused(ELSEWHERE);
        interpreterId = profile.id;
        await tx
          .update(agencyInterpreters)
          .set({ userId: created.id, updatedAt: new Date() })
          .where(and(eq(agencyInterpreters.interpreterId, profile.id), isNull(agencyInterpreters.userId)));
      } else {
        const [made] = await tx.insert(interpreters).values({ name, email, phone, userId: created.id }).returning({ id: interpreters.id });
        interpreterId = made.id;
      }
      await tx.insert(userTermsAcceptances).values({ userId: created.id, termsVersion: termsAndConditions.effectiveDate });
      return { userId: created.id, email, interpreterId, claimed: Boolean(profile) };
    });

    const who = { userId: done.userId, userEmail: done.email };
    await writeAuditLog({ ...who, action: "interpreter_signup_completed", details: `interpreterId=${done.interpreterId}` });
    // Anyone who tried to sign in with this address before the account existed must not leave its new owner locked out: the sign-in
    // lockout counts only failures after this action.
    await writeAuditLog({ ...who, action: "password_reset_completed", details: "via=signup" });
    if (done.claimed) {
      await writeAuditLog({ ...who, action: "interpreter_profile_claimed", details: `interpreterId=${done.interpreterId}; verified by email link` });
      await notifyAgencyAdmins({
        type: "agency",
        href: "/interpreters",
        title: "Profile claimed",
        message: `${(await getInterpreterDisplayName(done.interpreterId).catch(() => null)) || name} confirmed their email and linked an account to the profile you added.`,
      });
      revalidatePath("/interpreters");
    }
    return { success: true };
  } catch (err) {
    if (err instanceof Refused) return { success: false, error: err.message, ...(err.problem ? { problem: err.problem } : {}) };
    // Two confirmations racing: the unique address on the login (or profile) lets only one through.
    if (pgCode(err) === "23505") return { success: false, error: HAS_ACCOUNT };
    if (isMissingTable(err)) return { success: false, error: SIGNUP_NOT_READY };
    logError("completeSignup", err);
    return { success: false, error: FAILED };
  }
}
