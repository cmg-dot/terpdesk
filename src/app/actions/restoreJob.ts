"use server";

import { z } from "zod";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { logError } from "@/lib/logError";
import { afterRestore, restoreJobCore } from "@/lib/restoreJob";

export type RestoreJobResult = { success: true; message: string } | { success: false; error: string };

const REFUSED: Record<string, string> = {
  not_found: "This request no longer exists.",
  not_cancelled: "This job isn't cancelled, so there is nothing to restore.",
  voided: "This job was voided or returned, not cancelled, so it can't be restored.",
  ended: "This appointment has already ended, so it can't be restored.",
};

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "Job restored. 2 bookings are back." / "... and 1 position is open again because that interpreter is no longer free." Pure. */
function restoredMessage(reinstated: number, reopened: number): string {
  const back = reinstated === 0 ? "No bookings came back" : `${plural(reinstated, "booking is", "bookings are")} back`;
  if (reopened === 0) return `Job restored. ${back}.`;
  return `Job restored. ${back}, and ${plural(reopened, "position is", "positions are")} open again because ${reopened === 1 ? "that interpreter is" : "those interpreters are"} no longer free.`;
}

/**
 * "Restore job" on a cancelled request (lib/restoreJob.ts): bookings come back for interpreters still free, the rest reopen, and every
 * restore is audited. Agency staff only.
 */
export async function restoreJob(requestId: string): Promise<RestoreJobResult> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  if (!z.string().uuid().safeParse(requestId).success) return { success: false, error: REFUSED.not_found };
  try {
    const result = await restoreJobCore(requestId, {});
    if (result.status !== "restored") return { success: false, error: REFUSED[result.status] };
    await afterRestore(requestId, result, { userId: session.user.id, userEmail: session.user.email ?? null, label: session.user.name ?? "Agency staff" });
    return { success: true, message: restoredMessage(result.reinstated.length, result.opened.length) };
  } catch (err) {
    logError("restoreJob", err);
    return { success: false, error: "We could not restore the job. Please try again." };
  }
}
