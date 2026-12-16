import { eq } from "drizzle-orm";
import { getServerSession } from "next-auth";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { users } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { authOptions } from "@/lib/auth/options";
import type { AppRole } from "@/lib/auth/routes";
import { isPlatformAdminEmail } from "@/lib/platform/allowlist";

/**
 * The platform panel (/platform) is for the platform owners only, whatever role their login has. The list is PLATFORM_ADMIN_EMAILS
 * (comma-separated), matched against the login's CURRENT email in the database, never the one in the cookie. Everyone else (signed out,
 * idle past the limit, signed in but not listed, or when the list is unset or the database cannot be read) gets the app's ordinary 404,
 * so the panel cannot be discovered. The middleware is the first gate (on the cookie's email): it rewrites everyone else to a page that
 * does not exist, so they get a true 404 status, never a sign-in redirect. This check is the authority for whoever gets past it.
 */

export interface PlatformAdmin {
  userId: string;
  email: string;
  role: AppRole;
}

export { isPlatformAdminEmail };

async function currentEmail(userId: string): Promise<string | null> {
  try {
    const [row] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId)).limit(1);
    return row?.email ?? null;
  } catch {
    return null;
  }
}

/** Whether this login is a platform owner, by its current database email. Never throws; any doubt is false. For the Settings entry. */
export async function isPlatformAdmin(userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  return isPlatformAdminEmail(await currentEmail(userId));
}

/** The signed-in platform owner, or notFound(). Call at the top of every /platform layout, page and action. */
export async function requirePlatformAdmin(): Promise<PlatformAdmin> {
  const session = await getServerSession(authOptions);
  const user = session?.user;
  if (!user?.id || user.idleExpired) notFound();
  const email = await currentEmail(user.id);
  if (!email || !isPlatformAdminEmail(email)) notFound();
  return { userId: user.id, email, role: user.role };
}

/** One audit line per view. `details` is built from whitelisted words only (the tab and the filter). */
export async function logPlatformView(admin: PlatformAdmin, details: string): Promise<void> {
  await writeAuditLog({ userId: admin.userId, userEmail: admin.email, action: "platform_viewed", details });
}
