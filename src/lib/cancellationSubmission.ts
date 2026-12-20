import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreters, offers, requests } from "@/db/schema";
import { BOOKING_CANCELLED } from "@/lib/cancelJob";
import { loadCancellationRules } from "@/lib/cancellationRules";
import { interpreterCancellationVerdict } from "@/lib/interpreterCancellation";

export { loadCancellationRules } from "@/lib/cancellationRules";

/**
 * Who may file a cancellation form. Decided HERE, from the database, never from anything the browser sends: the form is for an
 * interpreter whose own booking the agency cancelled (not voided, not returned), when the cancellation is billable (billing's rule, or
 * staff's override). It no longer waits for NEXT_PUBLIC_BILLING_ENABLED (Option B, 2026-12-20). SERVER ONLY.
 */

export interface BillableCancelledBooking {
  /** The interpreter's own (cancelled) offer: it places them on their position of the job. */
  offerId: string;
  /** From the interpreters table, so the record never carries a name the browser typed. */
  interpreterName: string;
}

/** The interpreter's cancelled booking on `requestId` when a cancellation form may be filed for it, else null. */
export async function findBillableCancelledBooking(requestId: string, interpreterId: string): Promise<BillableCancelledBooking | null> {
  const [row] = await db
    .select({
      offerId: offers.id,
      name: interpreters.name,
      status: requests.status,
      canceledAt: requests.canceledAt,
      billingStatus: requests.billingStatus,
      createdAt: requests.createdAt,
      data: requests.data,
    })
    .from(offers)
    .innerJoin(requests, eq(offers.requestId, requests.id))
    .innerJoin(interpreters, eq(interpreters.id, offers.interpreterId))
    .where(and(eq(offers.requestId, requestId), eq(offers.interpreterId, interpreterId), eq(offers.status, BOOKING_CANCELLED)))
    .limit(1);
  if (!row) return null;
  return interpreterCancellationVerdict(row, await loadCancellationRules())?.billable ? { offerId: row.offerId, interpreterName: row.name } : null;
}
