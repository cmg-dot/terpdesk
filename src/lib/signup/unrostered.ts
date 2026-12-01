import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { agencyInterpreters, auditLogs, interpreters } from "@/db/schema";

/**
 * Interpreter accounts made by the old open sign-up (which asked for no proof of the email address) whose profile is on no approved
 * roster: the ones a person should look at. Read only, ids and a date only; nothing is changed. SERVER ONLY.
 */
export interface UnrosteredAccount {
  userId: string;
  interpreterId: string;
  createdAt: string;
}

export async function readUnrosteredOpenSignups(): Promise<UnrosteredAccount[]> {
  const made = await db.select({ userId: auditLogs.userId, createdAt: auditLogs.createdAt }).from(auditLogs).where(eq(auditLogs.action, "interpreter_registered"));
  const when = new Map(made.flatMap((row) => (row.userId ? [[row.userId, row.createdAt] as const] : [])));
  if (when.size === 0) return [];

  const profiles = await db
    .select({ id: interpreters.id, userId: interpreters.userId })
    .from(interpreters)
    .where(inArray(interpreters.userId, Array.from(when.keys())));
  if (profiles.length === 0) return [];

  const rostered = await db
    .select({ interpreterId: agencyInterpreters.interpreterId })
    .from(agencyInterpreters)
    .where(and(eq(agencyInterpreters.status, "approved"), inArray(agencyInterpreters.interpreterId, profiles.map((p) => p.id))));
  const onRoster = new Set(rostered.map((row) => row.interpreterId));

  return profiles.flatMap((p) => {
    const createdAt = p.userId ? when.get(p.userId) : undefined;
    return p.userId && createdAt && !onRoster.has(p.id) ? [{ userId: p.userId, interpreterId: p.id, createdAt: createdAt.toISOString() }] : [];
  });
}
