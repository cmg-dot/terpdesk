import { eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreters } from "@/db/schema";
import { logError } from "@/lib/logError";
import { PORTAL_LABEL, portalPath } from "@/lib/portalCopy";

/**
 * "Open terpDESK Portal" on the pages an email link opens (job details, timesheet, offer receipts). It goes to the job in the app (the
 * sign-in page brings a signed-out interpreter back to it). Hidden when the interpreter has no login yet: a shadow profile can't sign in.
 * SERVER ONLY.
 */

export { PORTAL_LABEL, portalPath };

/** The portal link for this interpreter, or null when they have no login, aren't known, or the lookup fails. */
export async function portalHrefFor(interpreterId: string | null | undefined, offerId: string | null): Promise<string | null> {
  if (!interpreterId) return null;
  try {
    const [row] = await db.select({ userId: interpreters.userId }).from(interpreters).where(eq(interpreters.id, interpreterId)).limit(1);
    return row?.userId ? portalPath(offerId) : null;
  } catch (err) {
    logError("portalHrefFor", err);
    return null;
  }
}
