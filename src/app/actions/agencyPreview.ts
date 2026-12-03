"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { agencyInterpreters } from "@/db/schema";
import type { ConnectionStatus } from "@/db/schema";
import { requireInterpreter } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { agencyNameOf, resolveJoinCode } from "@/lib/joinCodeResolve";
import { logError } from "@/lib/logError";

export type PreviewStatus = "new" | ConnectionStatus;
export type PreviewResult = { success: true; agencyName: string; status: PreviewStatus } | { success: false; error: string };

const NOT_READY = "Joining with a code is not available yet. Please check back soon.";
const CHECK_FAILED = "Could not check that code. Please try again.";

/**
 * "Check code": which agency a typed code belongs to and where the signed-in interpreter stands with it, before anything is sent. It
 * counts wrong tries through the same function as sending (so it is no cheaper a way to guess a code), writes nothing else and
 * grants nothing. The answer is advisory: sending checks the code again. It returns only the agency's name and the caller's own status.
 */
export async function previewAgencyConnection(codeInput: string): Promise<PreviewResult> {
  let interpreterId: string;
  let userId: string;
  let userEmail: string | null;
  try {
    const { session, interpreterId: id } = await requireInterpreter();
    interpreterId = id;
    userId = session.user.id;
    userEmail = session.user.email ?? null;
  } catch {
    return { success: false, error: "Verify your email before connecting with an agency." };
  }
  try {
    const found = await resolveJoinCode(codeInput, userId, userEmail);
    if ("error" in found) return { success: false, error: found.error };
    const [existing] = await db
      .select({ status: agencyInterpreters.status })
      .from(agencyInterpreters)
      .where(and(eq(agencyInterpreters.agencyId, found.agencyId), eq(agencyInterpreters.interpreterId, interpreterId)))
      .limit(1);
    return { success: true, agencyName: agencyNameOf(found.agencyId), status: existing?.status ?? "new" };
  } catch (err) {
    if (isMissingTable(err)) return { success: false, error: NOT_READY };
    logError("previewAgencyConnection", err);
    return { success: false, error: CHECK_FAILED };
  }
}
