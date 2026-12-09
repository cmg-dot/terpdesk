/** What a personal-job sign-off confirms, and when one can be taken. Pure. */

/** The hours a sign-off confirms: copied onto it when signed, and locked on the job until it is removed. */
export interface SignedHours {
  startsAt: string;
  endsAt: string;
  breakMinutes: number;
  timeZone: string;
  setting: string;
}

/** A sign-off as pages show it: never the pictures (those come from the image route, or the server for a PDF). */
export interface SignoffMeta {
  id: string;
  /** The job it was taken on; "" for a copy frozen on an invoice line. */
  jobId: string;
  signerName: string;
  interpreterName: string;
  /** ISO (UTC), the database's time. */
  signedAt: string;
  hours: SignedHours;
}

/** The job fields a sign-off locks. The time zone is with the times because it changes what they mean. Miles and the label stay free. */
export const HOURS_FIELDS = ["startsAt", "endsAt", "breakMinutes", "timeZone", "setting"] as const;

/** Nobody can confirm hours that have not started. */
export const canSign = (job: { startsAt: string }, nowMs: number): boolean => {
  const start = Date.parse(job.startsAt);
  return Number.isFinite(start) && start <= nowMs;
};

const sameInstant = (a: string, b: string): boolean => Date.parse(a) === Date.parse(b);

/** Whether `next` changes any hour the sign-off confirmed. Times are compared as instants, not as text. */
export function changedHours(signed: SignedHours, next: SignedHours): boolean {
  return (
    !sameInstant(signed.startsAt, next.startsAt) ||
    !sameInstant(signed.endsAt, next.endsAt) ||
    signed.breakMinutes !== next.breakMinutes ||
    signed.timeZone !== next.timeZone ||
    (signed.setting ?? "") !== (next.setting ?? "")
  );
}

/** The capture screen's Save: the signer's printed name, the staff box, and a drawing on both pads. */
export function readyToSave(v: { signerName: string; staffConfirmed: boolean; signerSignature: string | null; interpreterSignature: string | null }): boolean {
  return v.signerName.trim().length >= 2 && v.staffConfirmed && Boolean(v.signerSignature) && Boolean(v.interpreterSignature);
}

/** How long after a job ends its card still says "Ready for sign-off" (older ones keep the button, without the badge). */
export const READY_WINDOW_DAYS = 14;

/**
 * The card's sign-off state: "signed" once signed; "ready" when it ended within the window, is not on a sent or paid invoice (a draft is
 * fine) and Pro has not lapsed; otherwise none. A job still in progress is not "ready" yet.
 */
export function signoffBadge(job: { startsAt: string; endsAt: string }, s: { signed: boolean; invoicedLabel?: string; locked: boolean }, nowMs: number): "signed" | "ready" | null {
  if (s.signed) return "signed";
  if (s.locked || (s.invoicedLabel && s.invoicedLabel !== "Draft")) return null;
  const ended = Date.parse(job.endsAt);
  if (!Number.isFinite(ended) || ended > nowMs) return null;
  return nowMs - ended <= READY_WINDOW_DAYS * 24 * 60 * 60 * 1000 ? "ready" : null;
}
