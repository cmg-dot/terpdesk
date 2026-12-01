import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { agencyJoinCodes } from "@/db/signupSchema";
import { CUSTOM_JOIN_CODE_TTL_DAYS, JOIN_CODE_TTL_DAYS, generateJoinCode, hashJoinCode, normalizeJoinCode } from "@/lib/joinCodes";

/**
 * Reads and writes of agency join codes. Plain server code (not a Server Action): the callers check who is asking. At most one code
 * per agency is not revoked (a unique index in 0019), so making a new one revokes the old one first, in one transaction.
 */

export interface ActiveJoinCode {
  /** The last four characters, for staff to tell codes apart. */
  hint: string;
  expiresAt: string;
}

const current = () => and(isNull(agencyJoinCodes.revokedAt), gt(agencyJoinCodes.expiresAt, new Date()));
const unrevoked = (agencyId: string) => and(eq(agencyJoinCodes.agencyId, agencyId), isNull(agencyJoinCodes.revokedAt));

export async function readActiveJoinCode(agencyId: string): Promise<ActiveJoinCode | null> {
  const [row] = await db
    .select({ hint: agencyJoinCodes.codeHint, expiresAt: agencyJoinCodes.expiresAt })
    .from(agencyJoinCodes)
    .where(and(eq(agencyJoinCodes.agencyId, agencyId), current()))
    .limit(1);
  return row ? { hint: row.hint, expiresAt: row.expiresAt.toISOString() } : null;
}

/** A code staff chose: the form they are shown, and the form that is stored (see checkCustomJoinCode). */
export interface ChosenCode {
  display: string;
  normalized: string;
}

/**
 * Makes a new code (a random one, or the one staff chose) and returns it. This is the only moment the code exists in readable form.
 * The same chosen code can be made again, to renew it or to turn it back on: its old row, revoked or run out, is reused.
 */
export async function replaceJoinCode(agencyId: string, userId: string, chosen?: ChosenCode): Promise<ActiveJoinCode & { code: string }> {
  const code = chosen?.display ?? generateJoinCode();
  const normalized = chosen?.normalized ?? (normalizeJoinCode(code) as string);
  const hint = normalized.slice(-4);
  const expiresAt = new Date(Date.now() + (chosen ? CUSTOM_JOIN_CODE_TTL_DAYS : JOIN_CODE_TTL_DAYS) * 86_400_000);
  const row = { agencyId, codeHash: hashJoinCode(normalized), codeHint: hint, createdByUserId: userId, expiresAt };
  await db.transaction(async (tx) => {
    await tx.update(agencyJoinCodes).set({ revokedAt: new Date() }).where(unrevoked(agencyId));
    await tx
      .insert(agencyJoinCodes)
      .values(row)
      .onConflictDoUpdate({ target: agencyJoinCodes.codeHash, set: { agencyId, codeHint: hint, createdByUserId: userId, createdAt: new Date(), expiresAt, revokedAt: null } });
  });
  return { code, hint, expiresAt: expiresAt.toISOString() };
}

export async function revokeJoinCodes(agencyId: string): Promise<void> {
  await db.update(agencyJoinCodes).set({ revokedAt: new Date() }).where(unrevoked(agencyId));
}

/** The agency a (normalized) code belongs to, if it is neither revoked nor expired. */
export async function agencyForCode(normalized: string): Promise<string | null> {
  const [row] = await db
    .select({ agencyId: agencyJoinCodes.agencyId })
    .from(agencyJoinCodes)
    .where(and(eq(agencyJoinCodes.codeHash, hashJoinCode(normalized)), current()))
    .limit(1);
  return row?.agencyId ?? null;
}
