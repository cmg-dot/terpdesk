/** The limits and fixed choices of personal invoicing. Pure and shared by the browser, the server and the database checks (migration 0022). */

export const MAX_LINES = 100;
export const MAX_INVOICE_CENTS = 10_000_000;
export const MAX_PAYERS = 50;
export const MAX_INVOICES = 2000;
export const MAX_HOURLY_CENTS = 100_000;
export const MAX_MILEAGE_TENTHS = 1000;

export const MINIMUM_OPTIONS = [0, 30, 60, 90, 120, 180, 240] as const;
export const ROUNDING_OPTIONS = [1, 15, 30, 60] as const;

export const PAYMENT_TERMS = ["due_on_receipt", "net_15", "net_30", "net_45", "net_60"] as const;
export type PaymentTerms = (typeof PAYMENT_TERMS)[number];
export const TERMS_LABELS: Record<PaymentTerms, string> = {
  due_on_receipt: "Due on receipt",
  net_15: "Net 15",
  net_30: "Net 30",
  net_45: "Net 45",
  net_60: "Net 60",
};
export const TERMS_DAYS: Record<PaymentTerms, number> = { due_on_receipt: 0, net_15: 15, net_30: 30, net_45: 45, net_60: 60 };
export const isPaymentTerms = (value: unknown): value is PaymentTerms => (PAYMENT_TERMS as readonly unknown[]).includes(value);

export const INVOICE_STATUSES = ["draft", "sent", "paid", "void"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];
