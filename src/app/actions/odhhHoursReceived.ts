"use server";

import { eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { requests } from "@/db/schema";
import type { RequestData } from "@/db/schema";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { logError } from "@/lib/logError";
import { logActivity } from "@/lib/requestActivity";
import { isStateJobRequest } from "@/lib/stateJob";

const inputSchema = z.object({ requestId: z.string().uuid(), received: z.boolean() });

export type OdhhHoursReceivedResult = { success: true; received: boolean } | { success: false; error: string };

const FAILED = "We could not save that. Please try again.";

/**
 * Staff mark that the state already has a job's hours ("Hours received"), or undo it: the fallback when the state's report never reached
 * terpDESK. While it is set, the interpreter's post-job "submit your ODHH hours" email is not sent (api/cron/odhh-reminders). Agency staff
 * only, state jobs only; only `intake.odhhHoursReceived` (and when) changes.
 */
export async function setOdhhHoursReceived(input: { requestId: string; received: boolean }): Promise<OdhhHoursReceivedResult> {
  let staffName = "Agency staff";
  try {
    const session = await requireRole("agency");
    staffName = session.user.name ?? staffName;
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "That job could not be found." };
  const { requestId, received } = parsed.data;

  try {
    const [job] = await db.select({ data: requests.data }).from(requests).where(eq(requests.id, requestId)).limit(1);
    if (!job) return { success: false, error: "That job could not be found." };
    if (!isStateJobRequest({ isStateJob: undefined, data: job.data })) return { success: false, error: "Only a state job has hours reported to the state." };
    const mark = JSON.stringify({ odhhHoursReceived: received, odhhHoursReceivedAt: received ? new Date().toISOString() : null });
    await db
      .update(requests)
      .set({ data: sql<RequestData>`jsonb_set(${requests.data}, '{intake}', coalesce(${requests.data}->'intake', '{}'::jsonb) || ${mark}::jsonb, true)`, updatedAt: new Date() })
      .where(eq(requests.id, requestId));
  } catch (err) {
    logError("setOdhhHoursReceived", err);
    return { success: false, error: FAILED };
  }
  await logActivity({
    requestId,
    kind: received ? "odhh_hours_received" : "odhh_hours_unmarked",
    audience: "agency",
    message: received ? "Marked the state's hours as received." : "Undid the hours received mark.",
    actorLabel: staffName,
  });
  revalidatePath(`/requests/${requestId}`);
  return { success: true, received };
}
