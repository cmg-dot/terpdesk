"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { offers } from "@/db/schema";
import { requireInterpreter, NOT_ALLOWED_MESSAGE } from "@/lib/auth/guards";
import { logError } from "@/lib/logError";
import { listAgencyMessages } from "@/lib/requestActivity";
import type { AgencyMessage } from "@/lib/requestActivity";
import { listOwnQuestions } from "@/lib/ownQuestions";
import type { OwnQuestion } from "@/lib/clarificationThread";

export type JobMessagesResult = { success: true; messages: AgencyMessage[] } | { success: false; error: string };
export type JobQuestionsResult = { success: true; questions: OwnQuestion[] } | { success: false; error: string };

/** The request behind one of the signed-in interpreter's own offers, or an error to show. */
async function ownRequest(offerId: string): Promise<{ requestId: string; interpreterId: string } | { error: string }> {
  let interpreterId: string;
  try {
    ({ interpreterId } = await requireInterpreter());
  } catch {
    return { error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = z.string().uuid().safeParse(offerId);
  if (!parsed.success) return { error: "Unknown job." };
  const [own] = await db
    .select({ requestId: offers.requestId })
    .from(offers)
    .where(and(eq(offers.id, parsed.data), eq(offers.interpreterId, interpreterId)))
    .limit(1);
  return own ? { requestId: own.requestId, interpreterId } : { error: "Unknown job." };
}

/** The agency's messages to the signed-in interpreter about one of their jobs (session-scoped: only their own). */
export async function getMyJobMessages(offerId: string): Promise<JobMessagesResult> {
  try {
    const own = await ownRequest(offerId);
    if ("error" in own) return { success: false, error: own.error };
    return { success: true, messages: await listAgencyMessages(own.requestId, own.interpreterId) };
  } catch (err) {
    logError("getMyJobMessages", err);
    return { success: false, error: "We could not load messages for this job." };
  }
}

/** READ ONLY: the signed-in interpreter's own questions on one of their jobs (id, text, time; never an answer or anyone else's). */
export async function getMyJobQuestions(offerId: string): Promise<JobQuestionsResult> {
  try {
    const own = await ownRequest(offerId);
    if ("error" in own) return { success: false, error: own.error };
    return { success: true, questions: await listOwnQuestions(own.requestId, own.interpreterId) };
  } catch (err) {
    logError("getMyJobQuestions", err);
    return { success: false, error: "We could not load your questions for this job." };
  }
}
