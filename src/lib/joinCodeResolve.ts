import { and, count, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { DEFAULT_AGENCY_ID, DEFAULT_AGENCY_NAME } from "@/lib/agency";
import { agencyForCode } from "@/lib/joinCodeStore";
import { MAX_WRONG_CODES, WRONG_CODE_WINDOW_MS, normalizeJoinCode } from "@/lib/joinCodes";

/**
 * The one place a typed join code becomes an agency, shared by sending a request and by checking a code first, so checking can never
 * be a cheaper way to guess a code than sending. SERVER ONLY.
 */

export const INVALID_CODE = "That code is not valid. Ask the agency for a current one.";
export const LOCKED = "Too many wrong codes. Wait 15 minutes and try again.";

/** The agency a typed code belongs to, or the message to show. Wrong tries are counted per login in the audit log (never the code). */
export async function resolveJoinCode(codeInput: unknown, userId: string, userEmail: string | null): Promise<{ agencyId: string } | { error: string }> {
  const [tries] = await db
    .select({ total: count() })
    .from(auditLogs)
    .where(and(eq(auditLogs.action, "join_code_failed"), eq(auditLogs.userId, userId), gt(auditLogs.createdAt, new Date(Date.now() - WRONG_CODE_WINDOW_MS))));
  if (Number(tries?.total ?? 0) >= MAX_WRONG_CODES) return { error: LOCKED };
  const normalized = normalizeJoinCode(codeInput);
  // Looked up even when it cannot be a code: a database without 0019 must say "not available", not count a wrong try.
  const found = await agencyForCode(normalized ?? "");
  const agencyId = normalized ? found : null;
  if (agencyId) return { agencyId };
  await writeAuditLog({ userId, userEmail, action: "join_code_failed", details: "" });
  return { error: INVALID_CODE };
}

/** The workspace has one agency and no agency table yet, so only its id has a name. */
export const agencyNameOf = (agencyId: string): string => (agencyId === DEFAULT_AGENCY_ID ? DEFAULT_AGENCY_NAME : "this agency");
