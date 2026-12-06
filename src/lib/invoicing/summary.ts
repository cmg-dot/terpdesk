import type { InvoiceStatus } from "@/lib/invoicing/limits";
import type { InvoiceSummary } from "@/lib/invoicing/types";

/** What the invoice list shows above and in it. Pure. */

export type InvoiceFilter = "all" | InvoiceStatus;
export const FILTERS: readonly { id: InvoiceFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "draft", label: "Draft" },
  { id: "sent", label: "Sent" },
  { id: "paid", label: "Paid" },
  { id: "void", label: "Void" },
];

/** Outstanding is what has been sent and not yet paid; paid is what has been paid. A draft and a void invoice are in neither. */
export function invoiceTotals(invoices: readonly InvoiceSummary[]): { outstandingCents: number; paidCents: number } {
  let outstandingCents = 0;
  let paidCents = 0;
  for (const i of invoices) {
    if (i.status === "sent") outstandingCents += i.totalCents;
    else if (i.status === "paid") paidCents += i.totalCents;
  }
  return { outstandingCents, paidCents };
}

export const filterInvoices = (invoices: readonly InvoiceSummary[], filter: InvoiceFilter): InvoiceSummary[] =>
  filter === "all" ? [...invoices] : invoices.filter((i) => i.status === filter);

export const countByFilter = (invoices: readonly InvoiceSummary[], filter: InvoiceFilter): number => filterInvoices(invoices, filter).length;
