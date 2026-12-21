import { and, eq, ilike } from "drizzle-orm";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { isPlainVoidData, isReturnedData } from "@/lib/voidReasons";

/**
 * Staff's billable / not billable choice on a cancelled job, or back to the notice rule ("auto"), kept in requests.billing_status. Shared
 * by the Billing page and the cancelled job's own page. A voided or returned job is never changed (its billing is already settled).
 * The caller checks who is asking and writes the audit. SERVER ONLY.
 */

export type CancellationOverrideValue = "auto" | "billable" | "not_billable";

export const NOT_CANCELLED_MESSAGE = "Only a cancelled job can be marked billable or not billable.";
export const NEVER_BILLED_MESSAGE = "A voided or returned job is never billed.";

const CANCELLED = "cancel%";

export const billingStatusFor = (value: CancellationOverrideValue): "cancelled_billable" | "cancelled_not_billable" | null =>
  value === "auto" ? null : value === "billable" ? "cancelled_billable" : "cancelled_not_billable";

/** The cancelled job as it was before the write (`changed` false when it already held that choice). Throws only on a database error. */
export async function overrideCancellationBilling(
  requestId: string,
  value: CancellationOverrideValue,
): Promise<{ ok: true; changed: boolean; job: { status: string; canceledAt: Date | null; billingStatus: string | null; createdAt: Date; data: unknown } } | { ok: false; error: string }> {
  const [job] = await db
    .select({ status: requests.status, canceledAt: requests.canceledAt, billingStatus: requests.billingStatus, createdAt: requests.createdAt, data: requests.data })
    .from(requests)
    .where(and(eq(requests.id, requestId), ilike(requests.status, CANCELLED)))
    .limit(1);
  if (!job) return { ok: false, error: NOT_CANCELLED_MESSAGE };
  if (isPlainVoidData(job.data) || isReturnedData(job.data)) return { ok: false, error: NEVER_BILLED_MESSAGE };
  const billingStatus = billingStatusFor(value);
  if ((job.billingStatus ?? null) === billingStatus) return { ok: true, changed: false, job };
  await db.update(requests).set({ billingStatus }).where(and(eq(requests.id, requestId), ilike(requests.status, CANCELLED)));
  return { ok: true, changed: true, job };
}
