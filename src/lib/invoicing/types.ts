import type { SignoffMeta } from "@/lib/signoffs/rules";
import type { InvoiceStatus, PaymentTerms } from "@/lib/invoicing/limits";
import type { RateTerms } from "@/lib/invoicing/math";

/** What the invoicing pages and the PDF are given: plain serializable values (dates as ISO text or yyyy-MM-dd), never a database row. */

export interface PayerView {
  id: string;
  name: string;
  address: string;
  reference: string;
  hourlyCents: number;
  minimumMinutes: number;
  roundingMinutes: number;
  mileageRateTenths: number;
  terms: PaymentTerms;
  archived: boolean;
}

export interface SettingsView {
  businessName: string;
  address: string;
  contact: string;
  paymentInstructions: string;
  nextNumber: number;
}

/** One job on an invoice, with every printed value copied in when it was added. `personalJobId` is null once the job itself is gone. */
export interface LineView {
  id: string;
  personalJobId: string | null;
  position: number;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  setting: string;
  workedMinutes: number;
  billedMinutes: number;
  serviceCents: number;
  countedMilesTenths: number;
  mileageCents: number;
  amountCents: number;
  /** The sign-off for this line: the job's current one on a draft, the copy frozen at Mark sent afterwards. */
  signoff?: SignoffMeta | null;
}

export interface InvoiceSummary {
  id: string;
  payerId: string;
  status: InvoiceStatus;
  number: number | null;
  /** The frozen name once sent, else the payer's current name. */
  payerName: string;
  invoiceDate: string | null;
  dueDate: string | null;
  paidOn: string | null;
  totalCents: number;
  createdAt: string;
}

/** The copies taken when an invoice is sent. They are all the PDF is drawn from. */
export interface FrozenCopy {
  number: number;
  invoiceDate: string;
  dueDate: string;
  sentAt: string;
  payer: { name: string; address: string; reference: string };
  from: { name: string; address: string; contact: string; paymentInstructions: string };
  rate: RateTerms;
  terms: PaymentTerms;
}

export interface InvoiceDetail {
  id: string;
  status: InvoiceStatus;
  payerId: string;
  serviceCents: number;
  mileageCents: number;
  totalCents: number;
  paidOn: string | null;
  /** null while a draft. */
  frozen: FrozenCopy | null;
  /** The payer as it is now (a draft is priced from it); null if it cannot be read. */
  payer: PayerView | null;
  lines: LineView[];
}

/** A sent, paid or void invoice: everything needed to draw it is in the frozen copy and the lines. */
export type SentInvoiceDetail = InvoiceDetail & { frozen: FrozenCopy };
export const isSent = (invoice: InvoiceDetail): invoice is SentInvoiceDetail => invoice.frozen !== null;
