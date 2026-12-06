"use server";

import { and, count, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { interpreterInvoices, interpreterPayers } from "@/db/invoicingSchema";
import { writeAuditLog } from "@/lib/audit";
import { DUPLICATE_PAYER, PAYER_HAS_DRAFTS, PAYER_HAS_INVOICES, PAYER_NOT_FOUND, TOO_MANY_PAYERS } from "@/lib/invoicing/copy";
import { failureFor, guardInvoicing, isUuid, pgCodeOf } from "@/lib/invoicing/guard";
import type { Failure } from "@/lib/invoicing/guard";
import { MAX_PAYERS } from "@/lib/invoicing/limits";
import { parsePayer } from "@/lib/validation/invoicing";
import type { PayerInput } from "@/lib/validation/invoicing";

/**
 * An interpreter's payers (their rate cards). Every action works only on rows of the signed-in interpreter. The audit log carries the
 * payer's id: never a name, an address or a rate.
 */

const refresh = () => revalidatePath("/my-work/invoices");

export async function savePayer(input: PayerInput & { id?: string }): Promise<{ success: true; id: string } | Failure> {
  const g = await guardInvoicing("savePayer");
  if (!g.ok) return g.failure;
  const { interpreterId } = g.own;
  const parsed = parsePayer(input);
  if (!parsed.ok) return { success: false, error: parsed.error, fieldErrors: parsed.fieldErrors };
  try {
    let id: string;
    if (input.id !== undefined) {
      if (!isUuid(input.id)) return { success: false, error: PAYER_NOT_FOUND };
      const [row] = await db
        .update(interpreterPayers)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(and(eq(interpreterPayers.id, input.id), eq(interpreterPayers.interpreterId, interpreterId), isNull(interpreterPayers.archivedAt)))
        .returning({ id: interpreterPayers.id });
      if (!row) return { success: false, error: PAYER_NOT_FOUND };
      id = row.id;
    } else {
      const [total] = await db.select({ total: count() }).from(interpreterPayers).where(and(eq(interpreterPayers.interpreterId, interpreterId), isNull(interpreterPayers.archivedAt)));
      if (Number(total?.total ?? 0) >= MAX_PAYERS) return { success: false, error: TOO_MANY_PAYERS };
      const [row] = await db.insert(interpreterPayers).values({ interpreterId, ...parsed.data }).returning({ id: interpreterPayers.id });
      id = row.id;
    }
    await writeAuditLog({ userId: g.own.userId, userEmail: g.own.userEmail, action: "invoice_payer_saved", details: `payerId=${id}` });
    refresh();
    return { success: true, id };
  } catch (err) {
    if (pgCodeOf(err) === "23505") return { success: false, error: "Please fix the highlighted fields.", fieldErrors: { name: DUPLICATE_PAYER } };
    return failureFor("savePayer", err);
  }
}

/** Hides a payer from new drafts. Refused while the payer has a draft, so a draft is never left pointing at an archived payer. */
export async function archivePayer(id: string): Promise<{ success: true } | Failure> {
  const g = await guardInvoicing("archivePayer");
  if (!g.ok) return g.failure;
  if (!isUuid(id)) return { success: false, error: PAYER_NOT_FOUND };
  const { interpreterId } = g.own;
  try {
    const [drafts] = await db
      .select({ total: count() })
      .from(interpreterInvoices)
      .where(and(eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoices.payerId, id), eq(interpreterInvoices.status, "draft")));
    if (Number(drafts?.total ?? 0) > 0) return { success: false, error: PAYER_HAS_DRAFTS };
    const rows = await db
      .update(interpreterPayers)
      .set({ archivedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(interpreterPayers.id, id), eq(interpreterPayers.interpreterId, interpreterId), isNull(interpreterPayers.archivedAt)))
      .returning({ id: interpreterPayers.id });
    if (rows.length === 0) return { success: false, error: PAYER_NOT_FOUND };
    await writeAuditLog({ userId: g.own.userId, userEmail: g.own.userEmail, action: "invoice_payer_archived", details: `payerId=${id}` });
    refresh();
    return { success: true };
  } catch (err) {
    return failureFor("archivePayer", err);
  }
}

/** Deletes a payer that has never been on an invoice. One that has is archived instead. */
export async function deletePayer(id: string): Promise<{ success: true } | Failure> {
  const g = await guardInvoicing("archivePayer");
  if (!g.ok) return g.failure;
  if (!isUuid(id)) return { success: false, error: PAYER_NOT_FOUND };
  const { interpreterId } = g.own;
  try {
    const [used] = await db.select({ total: count() }).from(interpreterInvoices).where(and(eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoices.payerId, id)));
    if (Number(used?.total ?? 0) > 0) return { success: false, error: PAYER_HAS_INVOICES };
    const rows = await db.delete(interpreterPayers).where(and(eq(interpreterPayers.id, id), eq(interpreterPayers.interpreterId, interpreterId))).returning({ id: interpreterPayers.id });
    if (rows.length === 0) return { success: false, error: PAYER_NOT_FOUND };
    await writeAuditLog({ userId: g.own.userId, userEmail: g.own.userEmail, action: "invoice_payer_deleted", details: `payerId=${id}` });
    refresh();
    return { success: true };
  } catch (err) {
    // The database refuses too, if an invoice was made between the check and the delete.
    if (pgCodeOf(err) === "23503") return { success: false, error: PAYER_HAS_INVOICES };
    return failureFor("deletePayer", err);
  }
}
