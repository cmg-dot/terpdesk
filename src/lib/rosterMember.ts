import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { agencyInterpreters } from "@/db/schema";
import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { ensureAgencyInterpreterColumns } from "@/lib/agencyInterpreterColumns";
import { isUuid } from "@/lib/availability/ids";

/**
 * Whether an interpreter is on this agency's roster. Agency tools that take an interpreter id from the browser ask this first, so a
 * person who merely registered (or whose request is pending, declined or revoked) cannot be offered a job, probed for availability
 * or named. SERVER ONLY. A failed read throws: the caller decides what to refuse.
 */

export const NOT_ON_ROSTER_MESSAGE = "That interpreter isn't on your active roster.";

/** True when any of the ids has an approved roster entry; `activeOnly` also leaves out archived people. Non-UUIDs match nothing. */
export async function isRosterMember(ids: string | readonly string[], opts: { activeOnly?: boolean } = {}): Promise<boolean> {
  const wanted = (typeof ids === "string" ? [ids] : ids).filter(isUuid);
  if (wanted.length === 0) return false;
  await ensureAgencyInterpreterColumns();
  const conditions = [eq(agencyInterpreters.agencyId, DEFAULT_AGENCY_ID), eq(agencyInterpreters.status, "approved"), inArray(agencyInterpreters.interpreterId, wanted)];
  if (opts.activeOnly) conditions.push(eq(agencyInterpreters.isActive, true));
  const rows = await db.select({ interpreterId: agencyInterpreters.interpreterId }).from(agencyInterpreters).where(and(...conditions)).limit(1);
  return rows.length > 0;
}

/** Which of these ids have an approved roster entry (archived or not), in one read. A failed read throws. */
export async function rosterMemberIds(ids: readonly string[]): Promise<Set<string>> {
  const wanted = ids.filter(isUuid);
  if (wanted.length === 0) return new Set();
  await ensureAgencyInterpreterColumns();
  const rows = await db
    .select({ interpreterId: agencyInterpreters.interpreterId })
    .from(agencyInterpreters)
    .where(and(eq(agencyInterpreters.agencyId, DEFAULT_AGENCY_ID), eq(agencyInterpreters.status, "approved"), inArray(agencyInterpreters.interpreterId, wanted)));
  return new Set(rows.map((row) => row.interpreterId));
}
