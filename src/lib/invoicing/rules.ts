import type { InvoiceStatus } from "@/lib/invoicing/limits";

/** The invoice status machine, what a lapsed Interpreter Pro interpreter may still do, and which jobs can be invoiced. Pure. */

const NEXT: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  draft: ["sent"],
  sent: ["paid", "void"],
  paid: ["sent"],
  void: [],
};

export const canTransition = (from: InvoiceStatus, to: InvoiceStatus): boolean => NEXT[from].includes(to);

export type InvoiceAction = "createDraft" | "editDraft" | "deleteDraft" | "send" | "markPaid" | "undoPaid" | "void" | "savePayer" | "archivePayer" | "saveSettings";

/** Income records stay accurate (marking paid and undoing it) and a draft can always be deleted; everything else is Interpreter Pro. */
const OPEN_WHEN_LAPSED: readonly InvoiceAction[] = ["markPaid", "undoPaid", "deleteDraft"];
export const lockedWhenLapsed = (action: InvoiceAction): boolean => !OPEN_WHEN_LAPSED.includes(action);

/** A job that has ended and has time worked. Whether it is already on a live invoice is the database's question. */
export function isInvoiceable(job: { endsAt: string; workedMinutes: number }, nowMs: number): boolean {
  const end = new Date(job.endsAt).getTime();
  return Number.isFinite(end) && end <= nowMs && job.workedMinutes > 0;
}
