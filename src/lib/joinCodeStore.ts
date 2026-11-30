import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { agencyJoinCodes } from "@/db/signupSchema";
import { JOIN_CODE_TTL_DAYS, generateJoinCode, hashJoinCode, normalizeJoinCode } from "@/lib/joinCodes";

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

/** Makes a new code and returns it. This is the only moment the code exists in readable form. */
export async function replaceJoinCode(agencyId: string, userId: string): Promise<ActiveJoinCode & { code: string }> {
  const code = generateJoinCode();
  const hint = code.slice(-4);
  const expiresAt = new Date(Date.now() + JOIN_CODE_TTL_DAYS * 86_400_000);
  await db.transaction(async (tx) => {
    await tx.update(agencyJoinCodes).set({ revokedAt: new Date() }).where(unrevoked(agencyId));
    await tx.insert(agencyJoinCodes).values({ agencyId, codeHash: hashJoinCode(normalizeJoinCode(code) as string), codeHint: hint, createdByUserId: userId, expiresAt });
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
