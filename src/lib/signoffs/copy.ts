/** What interpreters and signers read about personal-job sign-offs. No em dashes. */

export const STAFF_LABEL = "I am authorized staff of the organization this service was for. I am not the person who received interpreting.";
export const HOURS_LOCKED = "These hours are signed off. Remove the sign-off to change the date, times, time zone, break or setting.";
export const REMOVE_LOCKED_DRAFT = "This job is on a draft invoice. Remove it from the draft before removing its sign-off.";
export const REMOVE_LOCKED_INVOICE = "This job is on an invoice. Void the invoice (a paid one needs Undo paid first) before removing its sign-off.";
export const ALREADY_SIGNED = "This job already has a sign-off. Remove it first to take a new one.";
export const NOT_STARTED = "You can get a sign-off once the job has started.";
export const JOB_NOT_FOUND = "That job could not be found.";
export const SIGNOFF_NOT_FOUND = "That sign-off could not be found.";
export const NOT_READY = "Sign-offs are not set up on this database yet. Please check back soon.";
export const HOURS_CHANGED = "The job's hours changed after this screen opened. Close it, check the hours, and ask for the sign-off again.";
export const REMOVE_CONFIRM = "Remove this sign-off? It cannot be taken again once the signer has left.";
/** A job on a sent or paid invoice: that invoice was frozen without a sign-off, so one taken now could never print on it. */
export const sentWithoutSignoff = (label: string): string => `This job is on invoice ${label}, which was sent without a sign-off, so a sign-off taken now would not print on it. Void the invoice first to add one.`;
/** A sign-off picture that could not be fetched (the preview says so instead of showing an empty, unsigned-looking box). */
export const SIGNATURE_LOAD_ERROR = "Couldn't load this signature. Refresh to try again.";

export const HOURS_LOCKED_NOTE = "Hours locked: the date, times, time zone, break and setting can't be changed while signed.";

/** Why Remove sign-off is not offered: the job is on an invoice, and the server always refuses then. null when it can be removed. */
export function removeBlockedText(invoicedLabel?: string): string | null {
  if (!invoicedLabel) return null;
  return invoicedLabel === "Draft" ? "On a draft invoice. Remove it from the draft first." : `On invoice ${invoicedLabel}. Remove it from the invoice first.`;
}
