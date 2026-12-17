import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { clientInterpreterBlocks } from "@/db/schema";
import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { isClientBlockReason, maskProviderOne } from "@/lib/clientConflict";
import type { ClientBlockReason } from "@/lib/clientConflict";
import { logError } from "@/lib/logError";
import { normalizeProviderOne } from "@/lib/providerOne";

/**
 * Reads of the client conflict / do-not-assign list (migration 0026), for the agency's own workspace only. Best-effort: a database without
 * the table (0026 not applied yet) or a failed read answers an empty list, so staffing never breaks over a warning. The WA # is never
 * logged, and it leaves the server only masked. SERVER ONLY.
 */

export interface ClientBlock {
  id: string;
  interpreterId: string;
  reason: ClientBlockReason | null;
}

const reasonOf = (value: unknown): ClientBlockReason | null => (isClientBlockReason(value) ? value : null);

/** The list for one client (by WA #). */
export async function blocksForProviderOne(providerOne: string): Promise<ClientBlock[]> {
  const wa = normalizeProviderOne(providerOne);
  if (wa === "") return [];
  try {
    const rows = await db
      .select({ id: clientInterpreterBlocks.id, interpreterId: clientInterpreterBlocks.interpreterId, reason: clientInterpreterBlocks.reason })
      .from(clientInterpreterBlocks)
      .where(and(eq(clientInterpreterBlocks.agencyId, DEFAULT_AGENCY_ID), eq(clientInterpreterBlocks.providerOne, wa)));
    return rows.map((r) => ({ id: r.id, interpreterId: r.interpreterId, reason: reasonOf(r.reason) }));
  } catch (err) {
    logError("blocksForProviderOne", err);
    return [];
  }
}

/** One interpreter's entries, for their profile: the client is the masked WA # only. */
export async function blocksForInterpreter(interpreterId: string): Promise<{ id: string; client: string; reason: ClientBlockReason | null; createdAt: string }[]> {
  try {
    const rows = await db
      .select({ id: clientInterpreterBlocks.id, providerOne: clientInterpreterBlocks.providerOne, reason: clientInterpreterBlocks.reason, createdAt: clientInterpreterBlocks.createdAt })
      .from(clientInterpreterBlocks)
      .where(and(eq(clientInterpreterBlocks.agencyId, DEFAULT_AGENCY_ID), eq(clientInterpreterBlocks.interpreterId, interpreterId)))
      .orderBy(desc(clientInterpreterBlocks.createdAt));
    return rows.map((r) => ({ id: r.id, client: maskProviderOne(r.providerOne), reason: reasonOf(r.reason), createdAt: new Date(r.createdAt).toISOString() }));
  } catch (err) {
    logError("blocksForInterpreter", err);
    return [];
  }
}
