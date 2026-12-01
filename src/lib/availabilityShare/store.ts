import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { availabilityShareLinks as links } from "@/db/availabilityShareSchema";
import { MAX_ACTIVE_LINKS } from "@/lib/validation/availabilityShare";

/**
 * The share link rows. Plain server code (not a Server Action). Every function that reads or changes a person's links is scoped by the
 * interpreter id its CALLER took from the session; the public page reaches a row only by the hash of the secret. The secret and its
 * hash are never returned.
 */

/** Views of one link allowed in an hour. Link-preview bots count. */
export const SHARE_VIEW_LIMIT = 60;

export interface ShareLinkSummary {
  id: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  lastViewedAt: string | null;
}

export type ShareTouch = { kind: "unknown" } | { kind: "limited" } | { kind: "ok"; interpreterId: string; expiresAt: Date };

/** On and not yet expired, by the database's clock. */
const active = (interpreterId: string) => and(eq(links.interpreterId, interpreterId), isNull(links.revokedAt), gt(links.expiresAt, sql`now()`));

/** The interpreter's active links, newest first. */
export async function listActiveLinks(interpreterId: string): Promise<ShareLinkSummary[]> {
  const rows = await db
    .select({ id: links.id, label: links.label, createdAt: links.createdAt, expiresAt: links.expiresAt, lastViewedAt: links.lastViewedAt })
    .from(links)
    .where(active(interpreterId))
    .orderBy(desc(links.createdAt));
  return rows.map((r) => ({ id: r.id, label: r.label, createdAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString(), lastViewedAt: r.lastViewedAt?.toISOString() ?? null }));
}

/**
 * Adds a link unless the interpreter already has five active ones. The lock makes a second create for the same person wait until the
 * first has committed, so two at the same instant cannot both count four. It is released when the transaction ends.
 */
export async function createLink(input: { interpreterId: string; label: string; tokenHash: string; expiresAt: Date }): Promise<{ ok: true; id: string } | { ok: false }> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`share-links:${input.interpreterId}`}))`);
    const [{ total }] = await tx.select({ total: count() }).from(links).where(active(input.interpreterId));
    if (Number(total) >= MAX_ACTIVE_LINKS) return { ok: false as const };
    const [row] = await tx.insert(links).values(input).returning({ id: links.id });
    return { ok: true as const, id: row.id };
  });
}

/** Ends one of the interpreter's own links. False when there was no such link still on. */
export async function revokeLink(interpreterId: string, linkId: string): Promise<boolean> {
  const rows = await db
    .update(links)
    .set({ revokedAt: new Date() })
    .where(and(eq(links.id, linkId), eq(links.interpreterId, interpreterId), isNull(links.revokedAt)))
    .returning({ id: links.id });
  return rows.length > 0;
}

/**
 * One view of the link with this hash, counted and answered in ONE statement, so two simultaneous views cannot both slip under the
 * limit (the calendar feed's touchFeed, for this table). A revoked, expired or unknown hash matches no row.
 */
export async function touchLink(tokenHash: string): Promise<ShareTouch> {
  const stale = sql`(${links.windowStartedAt} is null or ${links.windowStartedAt} <= now() - interval '1 hour')`;
  const nextCount = sql`(case when ${stale} then 1 else ${links.windowCount} + 1 end)`;
  const [row] = await db
    .update(links)
    .set({
      windowStartedAt: sql`case when ${stale} then now() else ${links.windowStartedAt} end`,
      windowCount: sql`${nextCount}`,
      lastViewedAt: sql`case when ${nextCount} <= ${SHARE_VIEW_LIMIT} then now() else ${links.lastViewedAt} end`,
    })
    .where(and(eq(links.tokenHash, tokenHash), isNull(links.revokedAt), gt(links.expiresAt, sql`now()`)))
    .returning({ interpreterId: links.interpreterId, expiresAt: links.expiresAt, windowCount: links.windowCount });
  if (!row) return { kind: "unknown" };
  if (row.windowCount > SHARE_VIEW_LIMIT) return { kind: "limited" };
  return { kind: "ok", interpreterId: row.interpreterId, expiresAt: row.expiresAt };
}
