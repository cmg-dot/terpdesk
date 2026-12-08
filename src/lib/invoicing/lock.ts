import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreterInvoiceLines, interpreterInvoices } from "@/db/invoicingSchema";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { formatInvoiceNumber } from "@/lib/invoicing/math";
import { logError } from "@/lib/logError";

/**
 * A personal job that is on a live invoice (a draft, or a sent or paid one; a void invoice's lines do not count) cannot be edited or
 * deleted: the invoice prints what the job was when it was added. Plain server code. It FAILS OPEN: a database without invoicing (no
 * table) or any read error means "not locked", so invoicing can never stop someone from managing their own jobs.
 */

export interface JobInvoiceLock {
  /** "INV-0003", or "Draft". */
  label: string;
  draft: boolean;
  /** A paid invoice cannot be voided until it is set back to Sent. */
  paid: boolean;
}

export async function jobInvoiceLock(interpreterId: string, jobId: string): Promise<JobInvoiceLock | null> {
  try {
    const [row] = await db
      .select({ number: interpreterInvoices.number, status: interpreterInvoices.status })
      .from(interpreterInvoiceLines)
      .innerJoin(interpreterInvoices, eq(interpreterInvoiceLines.invoiceId, interpreterInvoices.id))
      .where(and(eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoiceLines.personalJobId, jobId), eq(interpreterInvoiceLines.counts, true)))
      .limit(1);
    if (!row) return null;
    return row.number === null ? { label: "Draft", draft: true, paid: false } : { label: formatInvoiceNumber(row.number), draft: false, paid: row.status === "paid" };
  } catch (err) {
    if (!isMissingTable(err)) logError("invoicing.lock", err);
    return null;
  }
}

export const lockMessage = (lock: JobInvoiceLock): string => {
  if (lock.draft) return "This job is on a draft invoice. Remove it from the draft to change it.";
  if (lock.paid) return `This job is on paid invoice ${lock.label}. Set the invoice back to Sent (Undo paid), then void it, to change this job.`;
  return `This job is on invoice ${lock.label}. Void the invoice to change it.`;
};

/** Every job of the interpreter that is on a live invoice, as "INV-0003" or "Draft". Empty when invoicing is not set up or cannot be read. */
export async function invoicedLabelsForMyWork(interpreterId: string): Promise<Record<string, string>> {
  try {
    const rows = await db
      .select({ personalJobId: interpreterInvoiceLines.personalJobId, number: interpreterInvoices.number })
      .from(interpreterInvoiceLines)
      .innerJoin(interpreterInvoices, eq(interpreterInvoiceLines.invoiceId, interpreterInvoices.id))
      .where(and(eq(interpreterInvoices.interpreterId, interpreterId), eq(interpreterInvoiceLines.counts, true)));
    const out: Record<string, string> = {};
    for (const r of rows) if (r.personalJobId) out[r.personalJobId] = r.number === null ? "Draft" : formatInvoiceNumber(r.number);
    return out;
  } catch (err) {
    if (!isMissingTable(err)) logError("invoicing.labels", err);
    return {};
  }
}
