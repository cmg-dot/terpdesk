import { db } from "@/db";
import { userPresence } from "@/db/presenceSchema";
import { logError } from "@/lib/logError";

/**
 * "Last seen" for the platform panel. Written from the browser's existing "still here" ping (at most once a minute while someone is
 * active) and at sign-in, but at most once every 5 minutes per session: the time of the last write rides in the session token, so the
 * throttle costs no read. Never throws: presence is only for display and must not get in the way of a session.
 */
export const PRESENCE_WRITE_MS = 5 * 60 * 1000;

export function shouldWritePresence(lastWrittenAt: unknown, now: number): boolean {
  if (typeof lastWrittenAt !== "number" || !Number.isFinite(lastWrittenAt)) return true;
  // A clock that went backwards (or a token stamped in the future) must not silence presence for good.
  return now < lastWrittenAt || now - lastWrittenAt >= PRESENCE_WRITE_MS;
}

/** Upserts the login's last-seen time. A database without 0025 (undefined table) is skipped silently; anything else is logged. */
export async function recordPresence(userId: string, at: Date): Promise<void> {
  try {
    await db.insert(userPresence).values({ userId, lastSeenAt: at }).onConflictDoUpdate({ target: userPresence.userId, set: { lastSeenAt: at } });
  } catch (err) {
    const code = (err as { code?: string; cause?: { code?: string } } | null)?.cause?.code ?? (err as { code?: string } | null)?.code;
    if (code !== "42P01") logError("recordPresence", err);
  }
}

/** Stamps the token and writes presence when the throttle allows. `write` is replaceable for tests. */
export async function notePresence(token: { id?: unknown; presenceAt?: number }, now = Date.now(), write = recordPresence): Promise<void> {
  if (typeof token.id !== "string" || !token.id) return;
  if (!shouldWritePresence(token.presenceAt, now)) return;
  token.presenceAt = now;
  try {
    await write(token.id, new Date(now));
  } catch {
    // recordPresence never throws; a replacement that does is ignored the same way.
  }
}
