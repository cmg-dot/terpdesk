"use server";

import { and, count, desc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { agencyInterpreters, auditLogs } from "@/db/schema";
import type { ConnectionStatus } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { requireInterpreter, requireRole } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { agencyForCode } from "@/lib/joinCodeStore";
import { MAX_WRONG_CODES, WRONG_CODE_WINDOW_MS, normalizeJoinCode } from "@/lib/joinCodes";
import { logError } from "@/lib/logError";
import { notifyAgencyAdmins } from "@/lib/notifications";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { ensureAgencyInterpreterColumns } from "@/lib/agencyInterpreterColumns";

export interface MyConnection {
  id: string;
  agencyId: string;
  status: ConnectionStatus;
}

export type RequestConnectionResult = { success: true } | { success: false; error: string };

const INVALID_CODE = "That code is not valid. Ask the agency for a current one.";
const LOCKED = "Too many wrong codes. Wait 15 minutes and try again.";
const NOT_READY = "Joining with a code is not available yet. Please check back soon.";
const SEND_FAILED = "Could not send your request. Please try again.";

/** The agency a typed code belongs to, or the message to show. Wrong tries are counted per login in the audit log (never the code). */
async function resolveCode(codeInput: unknown, userId: string, userEmail: string | null): Promise<{ agencyId: string } | { error: string }> {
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

/** Every connection (approved, pending, rejected) the signed-in interpreter has with an agency. */
export async function getMyConnections(): Promise<MyConnection[]> {
  const { interpreterId } = await requireInterpreter();
  const rows = await db
    .select({ id: agencyInterpreters.id, agencyId: agencyInterpreters.agencyId, status: agencyInterpreters.status })
    .from(agencyInterpreters)
    .where(eq(agencyInterpreters.interpreterId, interpreterId))
    .orderBy(desc(agencyInterpreters.createdAt));
  return rows;
}

/**
 * "Connect with an agency": the interpreter types the agency's join code, which records a pending request that the agency's staff
 * approve or reject. The interpreter is always the signed-in one; nothing is granted until the agency approves.
 */
export async function requestAgencyConnection(codeInput: string): Promise<RequestConnectionResult> {
  let interpreterId: string;
  let userId: string;
  let userEmail: string | null;
  let userName: string | null;
  try {
    const { session, interpreterId: id } = await requireInterpreter();
    interpreterId = id;
    userId = session.user.id;
    userEmail = session.user.email ?? null;
    userName = session.user.name ?? null;
  } catch {
    return { success: false, error: "Verify your email before connecting with an agency." };
  }

  let agencyId: string;
  try {
    const found = await resolveCode(codeInput, userId, userEmail);
    if ("error" in found) return { success: false, error: found.error };
    agencyId = found.agencyId;
  } catch (err) {
    if (isMissingTable(err)) return { success: false, error: NOT_READY };
    logError("requestAgencyConnection code", err);
    return { success: false, error: SEND_FAILED };
  }

  try {
    await ensureAgencyInterpreterColumns();
    const [existing] = await db
      .select({ status: agencyInterpreters.status })
      .from(agencyInterpreters)
      .where(and(eq(agencyInterpreters.agencyId, agencyId), eq(agencyInterpreters.interpreterId, interpreterId)))
      .limit(1);

    if (existing?.status === "approved") return { success: false, error: "You are already connected to this agency." };
    if (existing?.status === "pending") return { success: false, error: "You already have a pending request for this agency." };
    if (existing?.status === "rejected") {
      return { success: false, error: "This agency declined your earlier request. Contact the agency if this is a mistake." };
    }

    if (existing?.status === "revoked") {
      // Removed earlier: asking again reopens the request for the agency to decide.
      await db
        .update(agencyInterpreters)
        .set({ status: "pending", isActive: true, websitePermissionStatus: "not_shared", userId, updatedAt: new Date() })
        .where(and(eq(agencyInterpreters.agencyId, agencyId), eq(agencyInterpreters.interpreterId, interpreterId)));
    } else {
      await db.insert(agencyInterpreters).values({ agencyId, interpreterId, userId, status: "pending" });
    }
    await writeAuditLog({ userId, userEmail, action: "agency_connection_requested", details: `agencyId=${agencyId}` });
    const requesterName = (await getInterpreterDisplayName(interpreterId).catch(() => null)) || userName || userEmail;
    await notifyAgencyAdmins({
      type: "agency",
      href: "/interpreters?tab=requests",
      title: "New join request",
      message: `New join request from ${requesterName || "an interpreter"}.`,
    });
    return { success: true };
  } catch (err) {
    // Two clicks racing hit the unique (agency, interpreter) index.
    if ((err as { code?: string; cause?: { code?: string } } | null)?.code === "23505" || (err as { cause?: { code?: string } } | null)?.cause?.code === "23505") {
      return { success: false, error: "You already have a pending request for this agency." };
    }
    logError("requestAgencyConnection", err);
    return { success: false, error: SEND_FAILED };
  }
}

/** Number of agencies with an approved connection to the signed-in user's login. */
export async function getConnectedAgencyCount(): Promise<number> {
  const session = await requireRole("interpreter");
  const [row] = await db
    .select({ total: count() })
    .from(agencyInterpreters)
    .where(and(eq(agencyInterpreters.userId, session.user.id), eq(agencyInterpreters.status, "approved")));
  return Number(row?.total ?? 0);
}
