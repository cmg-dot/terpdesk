"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { offers, requests } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { MESSAGE_ANNOUNCEMENT, announceToBooked } from "@/lib/interpreterNotesNotice";
import { logError } from "@/lib/logError";
import { BOOKED_MESSAGE_MAX } from "@/lib/bookedMessage";
import { insertAgencyMessages, logActivity } from "@/lib/requestActivity";

const schema = z.object({
  requestId: z.string().uuid(),
  // Control characters out, line breaks kept.
  message: z.string().transform((v) => v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, " ").trim()).pipe(z.string().min(1).max(BOOKED_MESSAGE_MAX)),
});

export type MessageBookedResult = { success: true; sent: number } | { success: false; error: string };

/**
 * "Message everyone booked" (Josie, 2026-12-17): one message to each interpreter booked on the job, in their Questions and messages on the
 * job page and the secure job-details page. Each is told in the app and by an email that never carries the message
 * (lib/interpreterNotesNotice.ts). Agency staff only; the text is never logged or audited.
 */
export async function messageBookedInterpreters(input: unknown): Promise<MessageBookedResult> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: `Write a message of up to ${BOOKED_MESSAGE_MAX} characters.` };
  const { requestId, message } = parsed.data;
  const staffName = session.user.name ?? "Agency staff";

  let job;
  let interpreterIds: string[];
  try {
    [job] = await db
      .select({ id: requests.id, title: requests.title, createdAt: requests.createdAt, data: requests.data, status: requests.status, canceledAt: requests.canceledAt })
      .from(requests)
      .where(eq(requests.id, requestId))
      .limit(1);
    if (!job) return { success: false, error: "This request no longer exists." };
    if (job.canceledAt || /^cancel+ed$/i.test(job.status)) return { success: false, error: "This job was cancelled, so there is nobody to message." };
    const booked = await db
      .select({ interpreterId: offers.interpreterId })
      .from(offers)
      .where(and(eq(offers.requestId, requestId), eq(offers.status, "accepted")));
    interpreterIds = Array.from(new Set(booked.map((b) => b.interpreterId)));
    if (interpreterIds.length === 0) return { success: false, error: "Nobody is booked on this job yet." };
    await insertAgencyMessages(requestId, interpreterIds, message, staffName);
  } catch (err) {
    logError("messageBookedInterpreters", err);
    return { success: false, error: "We could not send the message. Please try again." };
  }

  const n = interpreterIds.length;
  await writeAuditLog({ userId: session.user.id, userEmail: session.user.email ?? null, action: "booked_interpreters_messaged", details: `requestId=${requestId}; recipients=${n}; length=${message.length}` });
  await logActivity({ requestId, kind: "booked_messaged", audience: "agency", message: `Message sent to ${n} booked interpreter${n === 1 ? "" : "s"}`, actorLabel: staffName });
  await announceToBooked(job, MESSAGE_ANNOUNCEMENT);
  revalidatePath(`/requests/${requestId}`);
  revalidatePath("/jobs/[id]", "page");
  return { success: true, sent: n };
}
