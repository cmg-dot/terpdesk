import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreters, notifications, users } from "@/db/schema";
import type { NotificationType } from "@/db/schema";
import { logError } from "@/lib/logError";

import { AGENCY_BANNER_KINDS, SCHEDULE_BANNER_KINDS } from "@/lib/bannerKinds";
import type { AgencyBannerKind, ScheduleBannerKind } from "@/lib/bannerKinds";

// The banner kinds live in lib/bannerKinds.ts (pure, so client components can read them); re-exported for the server callers.
export { AGENCY_BANNER_KINDS, SCHEDULE_BANNER_KINDS };
export type { AgencyBannerKind, ScheduleBannerKind };

export interface NotificationInput {
  title: string;
  /** No PHI: never put client names, appointment details or notes here. */
  message: string;
  type: NotificationType;
  href?: string;
  kind?: ScheduleBannerKind | AgencyBannerKind;
}

/**
 * Notification helpers for server actions. They never throw: a failed notification must not undo or block the
 * action that triggered it.
 *
 * SERVER ONLY: queries the database.
 */
export async function notifyUser(userId: string, input: NotificationInput): Promise<void> {
  try {
    await db.insert(notifications).values({ userId, ...input, href: input.href ?? null });
  } catch (err) {
    logError("notifyUser", err);
  }
}

/** Notifies the login that owns an interpreter profile. Shadow profiles have no login, so they are skipped. */
export async function notifyInterpreter(interpreterId: string, input: NotificationInput): Promise<void> {
  try {
    const [row] = await db
      .select({ userId: interpreters.userId })
      .from(interpreters)
      .where(eq(interpreters.id, interpreterId))
      .limit(1);
    if (row?.userId) await notifyUser(row.userId, input);
  } catch (err) {
    logError("notifyInterpreter", err);
  }
}

/**
 * notifyAgencyAdmins, once: nothing is sent when an alert with this same title and message already exists (a repeat delivery of the
 * same email). Never throws.
 */
export async function notifyAgencyAdminsOnce(input: NotificationInput): Promise<void> {
  try {
    const [already] = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(and(eq(notifications.title, input.title), eq(notifications.message, input.message)))
      .limit(1);
    if (already) return;
  } catch (err) {
    logError("notifyAgencyAdminsOnce", err);
    return;
  }
  await notifyAgencyAdmins(input);
}

/** Notifies every agency staff login. The workspace has a single agency, so all agency users are its admins. */
export async function notifyAgencyAdmins(input: NotificationInput): Promise<void> {
  try {
    const admins = await db.select({ id: users.id }).from(users).where(eq(users.role, "agency"));
    if (admins.length === 0) return;
    await db.insert(notifications).values(admins.map((a) => ({ userId: a.id, ...input, href: input.href ?? null })));
  } catch (err) {
    logError("notifyAgencyAdmins", err);
  }
}
