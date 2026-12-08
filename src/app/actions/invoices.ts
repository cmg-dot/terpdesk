"use server";

import { signoffTablesReady } from "@/lib/signoffs/store";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { writeAuditLog } from "@/lib/audit";
import { ALREADY_SENT, DRAFT_PROBLEMS, INVOICE_NOT_FOUND, JOB_TAKEN, ONLY_SENT_PAID, SEND_PROBLEMS } from "@/lib/invoicing/copy";
import { failureFor, guardInvoicing, interpreterToday, isUuid, pgCodeOf } from "@/lib/invoicing/guard";
import type { Failure, Own } from "@/lib/invoicing/guard";
import { readInvoice } from "@/lib/invoicing/store";
import { deleteDraft, saveDraft, sendInvoice, setPaid, voidInvoice } from "@/lib/invoicing/writes";
import { parseDraft, parsePaidOn } from "@/lib/validation/invoicing";

/**
 * The invoice actions. Each starts with the signed-in interpreter, then (for what Interpreter Pro covers) the lapsed check, and works
 * only on that interpreter's own rows; a bad or foreign id is one generic "not found". The audit log carries the invoice id only.
 */

const NOT_FOUND: Failure = { success: false, error: INVOICE_NOT_FOUND };
const refresh = () => {
  revalidatePath("/my-work/invoices");
  revalidatePath("/my-work");
};
const audit = (own: Own, action: string, invoiceId: string) => writeAuditLog({ userId: own.userId, userEmail: own.userEmail, action, details: `invoiceId=${invoiceId}` });

/** Creates a draft, or (with `id`) replaces the payer and jobs of one of the interpreter's own drafts. */
export async function saveInvoiceDraft(input: { id?: string; payerId: string; jobIds: string[] }): Promise<{ success: true; id: string } | Failure> {
  const g = await guardInvoicing(input?.id === undefined ? "createDraft" : "editDraft");
  if (!g.ok) return g.failure;
  const parsed = parseDraft(input);
  if (!parsed.ok) return { success: false, error: parsed.error, fieldErrors: parsed.fieldErrors };
  if (input.id !== undefined && !isUuid(input.id)) return NOT_FOUND;
  try {
    const out = await db.transaction((tx) => saveDraft(tx, g.own.interpreterId, { draftId: input.id, ...parsed.data, now: new Date() }));
    if (!out.ok) return { success: false, error: DRAFT_PROBLEMS[out.reason] ?? INVOICE_NOT_FOUND };
    await audit(g.own, "invoice_draft_saved", out.id);
    refresh();
    return { success: true, id: out.id };
  } catch (err) {
    // Two drafts racing for one job: the database's unique index let only one through.
    if (pgCodeOf(err) === "23505") return { success: false, error: JOB_TAKEN };
    return failureFor("saveInvoiceDraft", err);
  }
}

export async function deleteInvoiceDraft(id: string): Promise<{ success: true } | Failure> {
  const g = await guardInvoicing("deleteDraft");
  if (!g.ok) return g.failure;
  if (!isUuid(id)) return NOT_FOUND;
  try {
    const out = await deleteDraft(db, g.own.interpreterId, id);
    if (!out.ok) return { success: false, error: out.reason === "wrong_status" ? "Only a draft can be deleted." : INVOICE_NOT_FOUND };
    await audit(g.own, "invoice_draft_deleted", id);
    refresh();
    return { success: true };
  } catch (err) {
    return failureFor("deleteInvoiceDraft", err);
  }
}

/** Assigns the next number and freezes the invoice. The interpreter downloads the PDF and sends it themselves. */
export async function sendInvoiceAction(id: string): Promise<{ success: true; number: number } | Failure> {
  const g = await guardInvoicing("send");
  if (!g.ok) return g.failure;
  if (!isUuid(id)) return NOT_FOUND;
  try {
    const today = await interpreterToday(g.own.interpreterId);
    // Asked first: on a database without sign-offs the copy is skipped instead of aborting the send.
    const copySignoffs = await signoffTablesReady();
    const out = await db.transaction((tx) => sendInvoice(tx, g.own.interpreterId, id, today, { copySignoffs }));
    if (!out.ok) return { success: false, error: SEND_PROBLEMS[out.reason] ?? INVOICE_NOT_FOUND };
    await audit(g.own, "invoice_sent", id);
    refresh();
    return { success: true, number: out.number };
  } catch (err) {
    return failureFor("sendInvoiceAction", err);
  }
}

export async function markInvoicePaid(id: string, paidOn: string): Promise<{ success: true } | Failure> {
  const g = await guardInvoicing("markPaid");
  if (!g.ok) return g.failure;
  if (!isUuid(id)) return NOT_FOUND;
  try {
    const invoice = await readInvoice(g.own.interpreterId, id);
    if (!invoice) return NOT_FOUND;
    if (invoice.status !== "sent" || !invoice.frozen) return { success: false, error: ONLY_SENT_PAID };
    const date = parsePaidOn(paidOn, invoice.frozen.invoiceDate, await interpreterToday(g.own.interpreterId));
    if (!date.ok) return { success: false, error: date.error, fieldErrors: { paidOn: date.error } };
    const out = await setPaid(db, g.own.interpreterId, id, date.paidOn);
    if (!out.ok) return out.reason === "wrong_status" ? { success: false, error: ONLY_SENT_PAID } : NOT_FOUND;
    await audit(g.own, "invoice_paid", id);
    refresh();
    return { success: true };
  } catch (err) {
    return failureFor("markInvoicePaid", err);
  }
}

export async function undoInvoicePaid(id: string): Promise<{ success: true } | Failure> {
  const g = await guardInvoicing("undoPaid");
  if (!g.ok) return g.failure;
  if (!isUuid(id)) return NOT_FOUND;
  try {
    const out = await setPaid(db, g.own.interpreterId, id, null);
    if (!out.ok) return out.reason === "wrong_status" ? { success: false, error: "Only a paid invoice can be changed back to sent." } : NOT_FOUND;
    await audit(g.own, "invoice_unpaid", id);
    refresh();
    return { success: true };
  } catch (err) {
    return failureFor("undoInvoicePaid", err);
  }
}

/** Voids a sent invoice. Its number is kept, and its jobs can be invoiced again. */
export async function voidInvoiceAction(id: string): Promise<{ success: true } | Failure> {
  const g = await guardInvoicing("void");
  if (!g.ok) return g.failure;
  if (!isUuid(id)) return NOT_FOUND;
  try {
    const out = await db.transaction((tx) => voidInvoice(tx, g.own.interpreterId, id, new Date()));
    if (!out.ok) return out.reason === "wrong_status" ? { success: false, error: "Only a sent invoice can be voided. Change a paid one back to sent first." } : NOT_FOUND;
    await audit(g.own, "invoice_voided", id);
    refresh();
    return { success: true };
  } catch (err) {
    return failureFor("voidInvoiceAction", err);
  }
}
