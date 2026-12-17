"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { clientFieldsOf, previousClientFor, recordClientFill, writeClientFields } from "@/lib/clientLookup";
import type { PreviousClient } from "@/lib/clientLookup";
import { logError } from "@/lib/logError";

/**
 * "Same WA # as a job on ...": the client's name and date of birth from the most recent previous job with this job's saved WA # (the
 * browser never sends a WA #). Agency staff only; nothing here is logged except fixed labels and counts (lib/clientLookup.ts).
 */

const NOT_FOUND = "This request no longer exists.";

export type PreviousClientResult = { success: true; match: PreviousClient | null } | { success: false; error: string };

export async function findPreviousClient(requestId: string): Promise<PreviousClientResult> {
  try {
    await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  if (!z.string().uuid().safeParse(requestId).success) return { success: false, error: NOT_FOUND };
  try {
    const job = await clientFieldsOf(requestId);
    if (!job) return { success: false, error: NOT_FOUND };
    return { success: true, match: await previousClientFor(job.wa, requestId) };
  } catch (err) {
    logError("findPreviousClient", err);
    return { success: false, error: "We could not look up this WA #." };
  }
}

export type FillClientResult = { success: true; clientName: string; clientDob: string } | { success: false; error: string };

/** "Fill name and DOB": staff asked for it, so both are written from the earlier job, replacing what the job had. */
export async function fillClientFromPrevious(requestId: string): Promise<FillClientResult> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  if (!z.string().uuid().safeParse(requestId).success) return { success: false, error: NOT_FOUND };
  try {
    const job = await clientFieldsOf(requestId);
    if (!job) return { success: false, error: NOT_FOUND };
    const match = await previousClientFor(job.wa, requestId);
    if (!match) return { success: false, error: "No earlier job with this WA # has a name and date of birth." };
    await writeClientFields(requestId, { name: match.name, dob: match.dob });
    await recordClientFill(requestId, 2, "staff", { userId: session.user.id ?? null, userEmail: session.user.email ?? null });
    revalidatePath(`/requests/${requestId}`);
    return { success: true, clientName: match.name, clientDob: match.dob };
  } catch (err) {
    logError("fillClientFromPrevious", err);
    return { success: false, error: "We could not fill the client's details. Please try again." };
  }
}
