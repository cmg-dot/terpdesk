"use server";

import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { writeAuditLog } from "@/lib/audit";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { readActiveJoinCode, replaceJoinCode, revokeJoinCodes } from "@/lib/joinCodeStore";
import type { ActiveJoinCode } from "@/lib/joinCodeStore";
import { checkCustomJoinCode } from "@/lib/joinCodes";
import { logError } from "@/lib/logError";

/** The agency staff's join code: see which one is active, make a new one (revoking the old), or turn it off. Agency staff only. */

export type JoinCodeStatus = { status: "ok"; active: ActiveJoinCode | null } | { status: "not_ready" | "error" };
export type CreateJoinCodeResult = ({ success: true; code: string } & ActiveJoinCode) | { success: false; error: string };
export type TurnOffJoinCodeResult = { success: true } | { success: false; error: string };

const NOT_READY = "Join codes are not set up on this database yet.";
const FAILED = "Something went wrong. Please try again.";

const staff = async () => {
  try {
    return await requireRole("agency");
  } catch {
    return null;
  }
};
const failure = (where: string, err: unknown): { success: false; error: string } => {
  if (isMissingTable(err)) return { success: false, error: NOT_READY };
  logError(where, err);
  return { success: false, error: FAILED };
};

export async function getJoinCodeStatus(): Promise<JoinCodeStatus> {
  if (!(await staff())) return { status: "error" };
  try {
    return { status: "ok", active: await readActiveJoinCode(DEFAULT_AGENCY_ID) };
  } catch (err) {
    if (isMissingTable(err)) return { status: "not_ready" };
    logError("getJoinCodeStatus", err);
    return { status: "error" };
  }
}

/** A new random code, or, when staff typed one, that code (checked here, not only in the browser). The audit row says which, never the code. */
export async function createJoinCode(customCode?: string): Promise<CreateJoinCodeResult> {
  const session = await staff();
  if (!session) return { success: false, error: NOT_ALLOWED_MESSAGE };
  const chosen = customCode === undefined ? null : checkCustomJoinCode(customCode);
  if (chosen && !chosen.ok) return { success: false, error: chosen.error };
  try {
    const made = await replaceJoinCode(DEFAULT_AGENCY_ID, session.user.id, chosen ?? undefined);
    await writeAuditLog({ userId: session.user.id, userEmail: session.user.email ?? null, action: "join_code_created", details: `agencyId=${DEFAULT_AGENCY_ID}; kind=${chosen ? "custom" : "random"}` });
    return { success: true, ...made };
  } catch (err) {
    return failure("createJoinCode", err);
  }
}

export async function turnOffJoinCode(): Promise<TurnOffJoinCodeResult> {
  const session = await staff();
  if (!session) return { success: false, error: NOT_ALLOWED_MESSAGE };
  try {
    await revokeJoinCodes(DEFAULT_AGENCY_ID);
    await writeAuditLog({ userId: session.user.id, userEmail: session.user.email ?? null, action: "join_code_revoked", details: `agencyId=${DEFAULT_AGENCY_ID}` });
    return { success: true };
  } catch (err) {
    return failure("turnOffJoinCode", err);
  }
}
