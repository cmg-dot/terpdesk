import { randomBytes } from "crypto";
import { lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { interpreters, users } from "@/db/schema";
import { interpreterSignups } from "@/db/signupSchema";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { getBaseUrl } from "@/lib/baseUrl";
import { logError } from "@/lib/logError";
import { isPlaceholderEmail } from "@/lib/placeholderEmail";
import { canSendAccountEmail } from "@/lib/signup/emails";
import type { SignupMailer } from "@/lib/signup/emails";
import { dailyCap, decideThrottle, readSignupCounts } from "@/lib/signup/throttle";
import { hashToken } from "@/lib/timesheetToken";
import { signupRequestSchema } from "@/lib/validation/signup";

/**
 * A request to sign up. It creates no login and no profile: it records the request and sends at most one email, and the account is
 * made only when the emailed link is confirmed (complete.ts). The answer is the same whatever the address is. SERVER ONLY.
 */

export type SignupRequestResult = { success: true } | { success: false; error: string; fieldErrors?: Partial<Record<"name" | "email" | "phone", string>> };

export const SIGNUP_LINK_TTL_MS = 24 * 60 * 60 * 1000;
const KEEP_ROWS_MS = 7 * 24 * 60 * 60 * 1000;
const IP_LIMITED = "Too many requests. Try again later.";
const BUSY = "Sign-up is busy. Try again tomorrow.";
const CANNOT_SEND = "Sign-up is not available right now.";
export const SIGNUP_NOT_READY = "Sign-up is not available yet. Please check back soon.";
const FAILED = "We could not process that. Please try again.";

type Situation = "new" | "claim" | "has_account" | "elsewhere" | "skip";

/** Both reads run for every address, so the cases cost the same. */
async function situationOf(email: string): Promise<Situation> {
  const [login] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
  const [profile] = await db.select({ userId: interpreters.userId }).from(interpreters).where(sql`lower(${interpreters.email}) = ${email}`).limit(1);
  if (isPlaceholderEmail(email)) return "skip";
  if (login) return "has_account";
  if (!profile) return "new";
  return profile.userId ? "elsewhere" : "claim";
}

export async function handleSignupRequest(input: unknown, deps: { ipHash: string; now: Date; mailer: SignupMailer }): Promise<SignupRequestResult> {
  const parsed = signupRequestSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<"name" | "email" | "phone", string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if ((field === "name" || field === "email" || field === "phone") && !fieldErrors[field]) fieldErrors[field] = issue.message;
    }
    return { success: false, error: "Please fix the highlighted fields.", fieldErrors };
  }
  const { name, email, phone, website } = parsed.data;
  if (website !== "") return { success: true };
  if (!canSendAccountEmail()) return { success: false, error: CANNOT_SEND };

  try {
    const decision = decideThrottle(await readSignupCounts(email, deps.ipHash, deps.now), dailyCap());
    if (decision === "ip") return { success: false, error: IP_LIMITED };
    if (decision === "busy") return { success: false, error: BUSY };
    if (decision === "email") return { success: true };

    await db.delete(interpreterSignups).where(lt(interpreterSignups.createdAt, new Date(deps.now.getTime() - KEEP_ROWS_MS)));
    const situation = await situationOf(email);
    // Only the hash is stored; the raw token exists solely in the emailed link.
    const token = situation === "new" || situation === "claim" ? randomBytes(32).toString("hex") : null;
    await db.insert(interpreterSignups).values({
      email,
      name,
      phone,
      tokenHash: token ? hashToken(token) : null,
      expiresAt: token ? new Date(deps.now.getTime() + SIGNUP_LINK_TTL_MS) : null,
      ipHash: deps.ipHash,
      createdAt: deps.now,
    });

    try {
      if (token) await deps.mailer.link(email, `${getBaseUrl()}/signup/interpreter/confirm?token=${token}`, situation === "claim");
      else if (situation === "has_account") await deps.mailer.haveAccount(email);
      else if (situation === "elsewhere") await deps.mailer.profileElsewhere(email);
    } catch (err) {
      // A send that fails answers like one that worked: the answer must not depend on the address.
      logError("signup send", err);
    }
    return { success: true };
  } catch (err) {
    if (isMissingTable(err)) return { success: false, error: SIGNUP_NOT_READY };
    logError("signup request", err);
    return { success: false, error: FAILED };
  }
}
