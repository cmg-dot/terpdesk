"use server";

import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import type { NotificationType } from "@/db/schema";
import { requireSession } from "@/lib/auth/guards";
import { logError } from "@/lib/logError";

export interface MyNotification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  /** The banner kind ("offer_accepted"), or null for a bell-only notice; the bell reads its category from it. */
  kind: string | null;
  href: string | null;
  isRead: boolean;
  createdAt: string;
}

const idSchema = z.string().uuid();
/**
 * Read means done everywhere: the notice also closes on the top banner (and its pop-up), so an answer read in the bell doesn't keep
 * showing on Home for two weeks. A notice already closed keeps the time it was closed.
 */
const READ_AND_CLOSED = { isRead: true, bannerDismissedAt: sql`coalesce(${notifications.bannerDismissedAt}, now())` };
const LIMIT = 30;

/** The signed-in user's latest notifications (newest first). Always scoped to the session user. */
export async function getMyNotifications(): Promise<MyNotification[]> {
  const session = await requireSession();
  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, session.user.id))
    .orderBy(desc(notifications.createdAt))
    .limit(LIMIT);
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    message: r.message,
    type: r.type,
    kind: r.kind,
    href: r.href,
    isRead: r.isRead,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Marks one of the signed-in user's notifications as read. Someone else's id matches nothing. */
export async function markNotificationRead(idInput: string): Promise<boolean> {
  const session = await requireSession();
  const parsed = idSchema.safeParse(idInput);
  if (!parsed.success) return false;
  try {
    await db
      .update(notifications)
      .set(READ_AND_CLOSED)
      .where(and(eq(notifications.id, parsed.data), eq(notifications.userId, session.user.id)));
    return true;
  } catch (err) {
    logError("markNotificationRead", err);
    return false;
  }
}

export async function markAllNotificationsRead(): Promise<boolean> {
  const session = await requireSession();
  try {
    await db
      .update(notifications)
      .set(READ_AND_CLOSED)
      // Also the ones read before this rule existed that still sit on a banner.
      .where(and(eq(notifications.userId, session.user.id), or(eq(notifications.isRead, false), isNull(notifications.bannerDismissedAt))));
    return true;
  } catch (err) {
    logError("markAllNotificationsRead", err);
    return false;
  }
}
