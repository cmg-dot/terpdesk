import { MAX_INVOICES, MAX_LINES, MAX_PAYERS } from "@/lib/invoicing/limits";

/** What interpreters read about invoicing. No em-dashes. */

export const NOT_LINKED = "Connect your interpreter profile (use the link we emailed you) before using invoices.";
export const NOT_READY = "Invoices are not set up on this database yet. Please check back soon.";
export const INVOICE_NOT_FOUND = "That invoice could not be found.";
export const PAYER_NOT_FOUND = "That payer could not be found.";
export const GENERIC_FAILURE = "We could not save that. Please try again.";
export const NO_SETTINGS = "Add your business name and address under Business details before sending.";
export const NUMBERING_STARTED = "You've already sent an invoice, so the starting number can't change. Reload the page.";
export const ALREADY_SENT = "That invoice has already been sent.";
export const ONLY_DRAFT = "Only a draft can be changed.";
export const ONLY_SENT_PAID = "Only a sent invoice can be marked paid.";
export const TOTAL_RANGE = "An invoice total must be from $0.01 to $100,000.00.";
export const ZERO_LINE =
  "One of these jobs rounds to $0.00: its billed time at this payer's hourly rate is worth less than half a cent, and no mileage is billed for it. Raise the hourly rate or the minimum time, or leave that job off.";
export const JOB_TAKEN = "One of those jobs is already on another invoice. Refresh and choose again.";
export const JOB_UNAVAILABLE = "One of those jobs cannot be invoiced (it must have ended and have time worked). Refresh and choose again.";
export const PAYER_ARCHIVED = "That payer is archived. Choose another payer.";
export const PAYER_HAS_DRAFTS = "This payer has draft invoices. Send or delete them first.";
export const PAYER_HAS_INVOICES = "This payer has invoices. Archive it instead.";
export const DUPLICATE_PAYER = "You already have a payer with that name.";
export const TOO_MANY_PAYERS = `You have reached the limit of ${MAX_PAYERS} payers. Delete or archive one to add more.`;
export const TOO_MANY_INVOICES = `You have reached the limit of ${MAX_INVOICES.toLocaleString("en-US")} invoices.`;
export const TOO_MANY_LINES = `An invoice can have ${MAX_LINES} jobs at most.`;
export const NO_JOBS = "Choose at least one job.";

/** The message for a draft that could not be saved. */
export const DRAFT_PROBLEMS: Record<string, string> = {
  no_jobs: NO_JOBS,
  too_many_jobs: TOO_MANY_LINES,
  too_many: TOO_MANY_INVOICES,
  payer_archived: PAYER_ARCHIVED,
  job_taken: JOB_TAKEN,
  job_unavailable: JOB_UNAVAILABLE,
  total_range: TOTAL_RANGE,
  zero_line: ZERO_LINE,
  not_found: "That invoice or payer could not be found.",
  wrong_status: ONLY_DRAFT,
};

export const SEND_PROBLEMS: Record<string, string> = {
  not_found: INVOICE_NOT_FOUND,
  wrong_status: ALREADY_SENT,
  no_settings: NO_SETTINGS,
  total_range: TOTAL_RANGE,
  zero_line: ZERO_LINE,
};
