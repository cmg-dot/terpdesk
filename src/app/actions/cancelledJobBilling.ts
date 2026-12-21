"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { billingStatusFor, overrideCancellationBilling } from "@/lib/cancellationOverride";
import { loadCancellationRules } from "@/lib/cancellationRules";
import { closedJobKind } from "@/lib/closedJob";
import { cancellationBillingState } from "@/lib/interpreterCancellation";
import type { CancellationBillingState } from "@/lib/interpreterCancellation";
import { logError } from "@/lib/logError";
import { logActivity } from "@/lib/requestActivity";
import { cancellationOverrideSchema } from "@/lib/validation/billing";

/**
 * The Billable / Not billable / Automatic switch on a cancelled job's page (Josie, 2026-12-21). AGENCY ONLY, and it works whether or
 * not the Billing module is switched on (production has it off). The choice is requests.billing_status, which the interpreter's
 * verdict, the ODHH reminders and billing already follow. Audited with ids only; the agency-only activity line says what was chosen.
 */

export type SetCancelledJobBillingResult = { success: true; billing: CancellationBillingState } | { success: false; error: string };

const ACTIVITY: Record<"auto" | "billable" | "not_billable", string> = {
  billable: "Cancellation marked billable by staff",
  not_billable: "Cancellation marked not billable by staff",
  auto: "Cancellation billing set back to automatic (notice rule)",
};

/** What the switch shows: null for anyone but agency staff, and for a job that is not a plain cancellation (voided, returned, live). */
export async function getCancelledJobBilling(requestId: string): Promise<CancellationBillingState | null> {
  try {
    await requireRole("agency");
  } catch {
    return null;
  }
  if (!z.string().uuid().safeParse(requestId).success) return null;
  try {
    const [job] = await db
      .select({ status: requests.status, canceledAt: requests.canceledAt, billingStatus: requests.billingStatus, createdAt: requests.createdAt, data: requests.data })
      .from(requests)
      .where(eq(requests.id, requestId))
      .limit(1);
    if (!job || closedJobKind(job) !== "cancelled") return null;
    return cancellationBillingState(job, await loadCancellationRules());
  } catch (error) {
    logError("getCancelledJobBilling", error);
    return null;
  }
}

export async function setCancelledJobBilling(input: unknown): Promise<SetCancelledJobBillingResult> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = cancellationOverrideSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Choose Automatic, Billable or Not billable." };
  const { requestId, value } = parsed.data;

  let done;
  try {
    done = await overrideCancellationBilling(requestId, value);
  } catch (error) {
    logError("setCancelledJobBilling", error);
    return { success: false, error: "We could not save that. Please try again." };
  }
  if (!done.ok) return { success: false, error: done.error };
  const billing = cancellationBillingState({ ...done.job, billingStatus: billingStatusFor(value) }, await loadCancellationRules());
  if (!done.changed) return { success: true, billing };

  await writeAuditLog({ userId: session.user.id ?? null, userEmail: session.user.email ?? null, action: "cancellation_billing_override", details: `requestId=${requestId}; value=${value}` });
  await logActivity({ requestId, kind: "cancellation_billing", audience: "agency", message: ACTIVITY[value], actorLabel: "Agency staff" });
  // The staff pages, then the interpreter's: the verdict decides the pill, the ODHH fields and the form on their job page.
  for (const path of [`/requests/${requestId}`, "/billing", "/jobs", "/interpreter-home", "/interpreter-calendar"]) revalidatePath(path);
  revalidatePath("/jobs/[id]", "page");
  return { success: true, billing };
}
