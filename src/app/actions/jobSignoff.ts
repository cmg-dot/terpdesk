"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";
import { writeAuditLog } from "@/lib/audit";
import { requireInterpreter } from "@/lib/auth/guards";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { logError } from "@/lib/logError";
import { toPersonalJobView } from "@/lib/personalJobs";
import { ALREADY_SIGNED, HOURS_CHANGED, JOB_NOT_FOUND, NOT_READY, NOT_STARTED, REMOVE_LOCKED_DRAFT, REMOVE_LOCKED_INVOICE, SIGNOFF_NOT_FOUND, sentWithoutSignoff } from "@/lib/signoffs/copy";
import { canSign, changedHours } from "@/lib/signoffs/rules";
import { insertSignoff, jobInvoiceFor, readJobSignoff, removeSignoff } from "@/lib/signoffs/store";
import type { SignoffMeta } from "@/lib/signoffs/store";
import { proLockMessage } from "@/lib/subscription/service";
import { parseSignoff } from "@/lib/validation/signoff";

/**
 * On-site sign-off for the interpreter's own personal jobs. The interpreter id is the session's, never the browser's. Taking a sign-off
 * is Interpreter Pro; removing one stays open (deletes do, as elsewhere). The audit log gets the job id only: never a name or a picture.
 */

export type CaptureSignoffResult = { success: true; signoff: SignoffMeta } | { success: false; error: string; fieldErrors?: Record<string, string> };
export type RemoveSignoffResult = { success: true } | { success: false; error: string };

const NOT_LINKED = "Connect your interpreter profile (use the link we emailed you) before taking sign-offs.";
const FAILED = "We could not save the sign-off. Please try again.";

const me = async () => {
  try {
    return await requireInterpreter();
  } catch {
    return null;
  }
};

export async function captureJobSignoff(input: unknown): Promise<CaptureSignoffResult> {
  const own = await me();
  if (!own) return { success: false, error: NOT_LINKED };
  const locked = await proLockMessage(own.interpreterId);
  if (locked) return { success: false, error: locked };
  const parsed = parseSignoff(input);
  if (!parsed.ok) return { success: false, error: parsed.error, fieldErrors: parsed.fieldErrors };
  try {
    // The job is read locked for the rest of the save, so an edit cannot change its hours between the check below and the insert.
    const outcome = await db.transaction(async (tx): Promise<{ error: string } | { jobId: string }> => {
      const [row] = await tx
        .select()
        .from(interpreterPersonalJobs)
        .where(and(eq(interpreterPersonalJobs.id, parsed.data.jobId), eq(interpreterPersonalJobs.interpreterId, own.interpreterId)))
        .limit(1)
        .for("update");
      if (!row) return { error: JOB_NOT_FOUND };
      const job = toPersonalJobView(row);
      if (!canSign(job, Date.now())) return { error: NOT_STARTED };
      // The signer confirmed what the screen showed; if the job changed since (another device), their signature does not cover it.
      if (changedHours(parsed.data.shownHours, { startsAt: job.startsAt, endsAt: job.endsAt, breakMinutes: job.breakMinutes, timeZone: job.timeZone, setting: job.setting })) return { error: HOURS_CHANGED };
      const lock = await jobInvoiceFor(own.interpreterId, job.id);
      if (lock && !lock.draft) return { error: sentWithoutSignoff(lock.label) };
      const made = await insertSignoff(tx, own.interpreterId, job, parsed.data);
      return made.ok ? { jobId: job.id } : { error: ALREADY_SIGNED };
    });
    if ("error" in outcome) return { success: false, error: outcome.error };
    const job = { id: outcome.jobId };
    await writeAuditLog({ userId: own.session.user.id, userEmail: own.session.user.email ?? null, action: "personal_job_signed", details: `jobId=${job.id}` });
    revalidatePath("/my-work");
    const signoff = await readJobSignoff(own.interpreterId, job.id);
    return signoff ? { success: true, signoff } : { success: false, error: FAILED };
  } catch (err) {
    if (isMissingTable(err)) return { success: false, error: NOT_READY };
    logError("captureJobSignoff", err);
    return { success: false, error: FAILED };
  }
}

export async function removeJobSignoff(jobId: string): Promise<RemoveSignoffResult> {
  const own = await me();
  if (!own) return { success: false, error: NOT_LINKED };
  if (!z.string().uuid().safeParse(jobId).success) return { success: false, error: SIGNOFF_NOT_FOUND };
  try {
    const out = await removeSignoff(db, own.interpreterId, jobId);
    if (!out.ok) return { success: false, error: out.reason === "on_draft" ? REMOVE_LOCKED_DRAFT : out.reason === "on_invoice" ? REMOVE_LOCKED_INVOICE : SIGNOFF_NOT_FOUND };
    await writeAuditLog({ userId: own.session.user.id, userEmail: own.session.user.email ?? null, action: "personal_job_signoff_removed", details: `jobId=${jobId}` });
    revalidatePath("/my-work");
    return { success: true };
  } catch (err) {
    if (isMissingTable(err)) return { success: false, error: NOT_READY };
    logError("removeJobSignoff", err);
    return { success: false, error: "We could not remove the sign-off. Please try again." };
  }
}
