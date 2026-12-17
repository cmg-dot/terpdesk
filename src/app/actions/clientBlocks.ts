"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { clientInterpreterBlocks, requests } from "@/db/schema";
import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { writeAuditLog } from "@/lib/audit";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { blocksForProviderOne } from "@/lib/clientBlocks";
import type { ClientBlock } from "@/lib/clientBlocks";
import { isClientBlockReason } from "@/lib/clientConflict";
import { logError } from "@/lib/logError";
import { normalizeProviderOne } from "@/lib/providerOne";
import { logActivity } from "@/lib/requestActivity";
import { isRosterMember } from "@/lib/rosterMember";

/**
 * The client conflict / do-not-assign list (Josie, 2026-12-18): who must not be assigned to a job's client, by the client's WA #. Agency staff
 * only. The WA # always comes from the job on the server, never from the browser, and is never written to a log or an audit row (ids only).
 */

const NOT_FOUND = "This request no longer exists.";

/** The job's own saved WA #, normalized ("" when it has none). */
async function waNumberOf(requestId: string): Promise<string | null> {
  const [job] = await db.select({ data: requests.data }).from(requests).where(eq(requests.id, requestId)).limit(1);
  if (!job) return null;
  const value = (job.data as { intake?: { providerOneNumber?: unknown } } | null)?.intake?.providerOneNumber;
  return typeof value === "string" ? normalizeProviderOne(value) : "";
}

export type ClientBlocksResult = { success: true; hasWaNumber: boolean; blocks: ClientBlock[] } | { success: false; error: string };

export async function getClientBlocks(requestId: string): Promise<ClientBlocksResult> {
  try {
    await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  if (!z.string().uuid().safeParse(requestId).success) return { success: false, error: NOT_FOUND };
  try {
    const wa = await waNumberOf(requestId);
    if (wa === null) return { success: false, error: NOT_FOUND };
    return { success: true, hasWaNumber: wa !== "", blocks: wa ? await blocksForProviderOne(wa) : [] };
  } catch (err) {
    logError("getClientBlocks", err);
    return { success: false, error: "We could not load the client's do-not-assign list." };
  }
}

const addSchema = z.object({ requestId: z.string().uuid(), interpreterId: z.string().uuid(), reason: z.string().refine(isClientBlockReason) });

export async function addClientBlock(input: unknown): Promise<{ success: true } | { success: false; error: string }> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = addSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Choose an interpreter and a reason." };
  const { requestId, interpreterId, reason } = parsed.data;
  try {
    const wa = await waNumberOf(requestId);
    if (wa === null) return { success: false, error: NOT_FOUND };
    if (wa === "") return { success: false, error: "Save the client's WA # first: the list belongs to that client." };
    if (!(await isRosterMember(interpreterId))) return { success: false, error: "That interpreter isn't on your roster." };
    const [row] = await db
      .insert(clientInterpreterBlocks)
      .values({ agencyId: DEFAULT_AGENCY_ID, providerOne: wa, interpreterId, reason, createdBy: session.user.id ?? null })
      .onConflictDoNothing()
      .returning({ id: clientInterpreterBlocks.id });
    if (row) {
      await writeAuditLog({ userId: session.user.id ?? null, userEmail: session.user.email ?? null, action: "client_block_added", details: `blockId=${row.id}; interpreterId=${interpreterId}` });
      await logActivity({ requestId, kind: "client_block", audience: "agency", message: "An interpreter was added to this client's do-not-assign list", actorLabel: session.user.name ?? "Agency staff" });
    }
  } catch (err) {
    logError("addClientBlock", err);
    return { success: false, error: "We could not save that. If this keeps happening, the do-not-assign list may not be set up yet." };
  }
  revalidatePath(`/requests/${requestId}`);
  return { success: true };
}

const removeSchema = z.object({ blockId: z.string().uuid() });

export async function removeClientBlock(input: unknown): Promise<{ success: true } | { success: false; error: string }> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = removeSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "That entry could not be found." };
  try {
    const [row] = await db
      .delete(clientInterpreterBlocks)
      .where(and(eq(clientInterpreterBlocks.id, parsed.data.blockId), eq(clientInterpreterBlocks.agencyId, DEFAULT_AGENCY_ID)))
      .returning({ id: clientInterpreterBlocks.id, interpreterId: clientInterpreterBlocks.interpreterId });
    if (row) await writeAuditLog({ userId: session.user.id ?? null, userEmail: session.user.email ?? null, action: "client_block_removed", details: `blockId=${row.id}; interpreterId=${row.interpreterId}` });
  } catch (err) {
    logError("removeClientBlock", err);
    return { success: false, error: "We could not remove that. Please try again." };
  }
  revalidatePath("/requests/[id]", "page");
  revalidatePath("/interpreters/[interpreterId]", "page");
  return { success: true };
}
