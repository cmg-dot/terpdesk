import { eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { offers, requests } from "@/db/schema";
import type { RequestData } from "@/db/schema";
import { resolveInterpreterIds } from "@/lib/availability/ids";
import { td_conflict } from "@/lib/availability/conflict";
import { writeAuditLog } from "@/lib/audit";
import { hasScheduleConflict } from "@/lib/fitConflict";
import { alertInterpreter } from "@/lib/lifecycleAlerts";
import { logError } from "@/lib/logError";
import { lockRequestForPosition } from "@/lib/positionClaim";
import { positionOfOffer, readPositions } from "@/lib/positions";
import type { PositionId } from "@/lib/positions";
import { logActivity } from "@/lib/requestActivity";
import { isRosterMember } from "@/lib/rosterMember";
import { clearedAssignmentFields, rebuildSlots, staffingFacts, statusAfterWithdraw } from "@/lib/staffing";
import { isVoidedData } from "@/lib/voidReasons";
import { resolveRequestTimes } from "@/utils/timezone";

/**
 * "Restore job": undoes an accidental cancellation (Josie, 2026-12-17). Under the request's row lock it brings back the bookings the
 * cancellation closed, for interpreters who are still free (on the active roster, with no other booking or busy time in the window); a
 * position whose interpreter is no longer free comes back open for staff to fill. Open offers the cancellation withdrew stay withdrawn.
 * Which bookings: the ids a cancellation saves (lib/cancelJob.ts), or for one made before that, the bookings cancelled at the
 * cancellation's own time. A void or a return is not a cancellation and is never restored here; nor is a job that has already ended.
 * SERVER ONLY.
 */

type Loose = Record<string, unknown>;
const asLoose = (value: unknown): Loose => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : {});

export interface ClosedBooking {
  offerId: string;
  interpreterId: string;
  position: PositionId;
}

interface OfferRow {
  id: string;
  interpreterId: string;
  status: string;
  updatedAt: Date | string | null;
}

/** How close to the cancellation's own time an older cancellation's bookings were closed (they share one transaction time). */
const SAME_MOMENT_MS = 2000;

/**
 * The bookings a cancellation closed, at most one per position (the latest), in position order. Pure. `canceledAt` is the job's column,
 * used only when the job has no cancellation record at all.
 */
export function bookingsClosedBy(data: unknown, canceledAt: Date | string | null, rows: readonly OfferRow[]): ClosedBooking[] {
  const record = asLoose(asLoose(data).cancellation);
  const saved = Array.isArray(record.bookedOfferIds) ? record.bookedOfferIds.filter((id): id is string => typeof id === "string") : null;
  const when = Date.parse(typeof record.recordedAt === "string" ? record.recordedAt : canceledAt ? new Date(canceledAt).toISOString() : "");
  const closed = rows.filter((row) => {
    if (row.status !== "cancelled") return false;
    if (saved) return saved.includes(row.id);
    const at = row.updatedAt ? new Date(row.updatedAt).getTime() : Number.NaN;
    return Number.isFinite(when) && Number.isFinite(at) && Math.abs(at - when) <= SAME_MOMENT_MS;
  });
  const offerPositions = asLoose(data).offerPositions;
  const byPosition = new Map<PositionId, OfferRow>();
  for (const row of closed) {
    const position = positionOfOffer(offerPositions, row.id);
    const held = byPosition.get(position);
    if (!held || new Date(row.updatedAt ?? 0).getTime() > new Date(held.updatedAt ?? 0).getTime()) byPosition.set(position, row);
  }
  return Array.from(byPosition.entries())
    .sort(([a], [b]) => a - b)
    .map(([position, row]) => ({ offerId: row.id, interpreterId: row.interpreterId, position }));
}

/** Still free for the job: on the active roster, and no other booking or busy time overlaps it (this job's own bookings excluded). */
export async function interpreterStillFree(interpreterId: string, startsAt: Date, endsAt: Date, requestId: string): Promise<boolean> {
  const ids = await resolveInterpreterIds(interpreterId);
  if (!(await isRosterMember(ids, { activeOnly: true }))) return false;
  return !(await hasScheduleConflict({ interpreterIds: ids, startsAtUtc: startsAt, endsAtUtc: endsAt, excludeRequestId: requestId }, td_conflict));
}

export type RestoreResult =
  | { status: "restored"; reinstated: ClosedBooking[]; opened: ClosedBooking[]; jobStatus: string }
  | { status: "not_found" | "not_cancelled" | "voided" | "ended" };

type Executor = Pick<typeof db, "transaction">;

export async function restoreJobCore(
  requestId: string,
  opts: { now?: Date; isFree?: (interpreterId: string, startsAt: Date, endsAt: Date, requestId: string) => Promise<boolean> },
  exec: Executor = db,
): Promise<RestoreResult> {
  const now = opts.now ?? new Date();
  const isFree = opts.isFree ?? interpreterStillFree;
  return exec.transaction(async (tx): Promise<RestoreResult> => {
    const locked = await lockRequestForPosition(tx, requestId);
    if (!locked) return { status: "not_found" };
    if (!/^cancell?ed$/i.test(locked.status.trim())) return { status: "not_cancelled" };
    if (isVoidedData(locked.data)) return { status: "voided" };
    const times = resolveRequestTimes({ createdAt: locked.createdAt, data: locked.data });
    const startsAt = new Date(times.startsAt);
    const endsAt = new Date(times.endsAt);
    if (!Number.isNaN(endsAt.getTime()) && endsAt <= now) return { status: "ended" };

    const [row] = await tx.select({ canceledAt: requests.canceledAt, billingStatus: requests.billingStatus }).from(requests).where(eq(requests.id, requestId)).limit(1);
    const all = await tx
      .select({ id: offers.id, interpreterId: offers.interpreterId, status: offers.status, updatedAt: offers.updatedAt })
      .from(offers)
      .where(eq(offers.requestId, requestId));
    const active = new Set(readPositions(locked.data).ids);
    const closed = bookingsClosedBy(locked.data, row?.canceledAt ?? null, all).filter((b) => active.has(b.position));

    const reinstated: ClosedBooking[] = [];
    const opened: ClosedBooking[] = [];
    for (const booking of closed) (await isFree(booking.interpreterId, startsAt, endsAt, requestId) ? reinstated : opened).push(booking);

    if (reinstated.length > 0) {
      await tx.update(offers).set({ status: "accepted", updatedAt: now }).where(inArray(offers.id, reinstated.map((b) => b.offerId)));
    }

    // A position that does not come back is open: its slot names nobody, and nor do the older per-position fields.
    const { cancellation, ...rest } = locked.data;
    const record = asLoose(cancellation);
    let data: Loose = { ...rest };
    for (const b of opened) data = { ...data, ...clearedAssignmentFields(b.position) };
    const openPositions = new Set(opened.map((b) => b.position));
    const slots = rebuildSlots({ ids: readPositions(data).ids, existing: data.slots, replacements: asLoose(data.slotReplacements) as Record<string, boolean> }).map((slot) =>
      openPositions.has(slot.positionIndex as PositionId) ? { ...slot, reservedBy: null, interpreterName: undefined } : slot,
    );
    const restorations = Array.isArray(data.restorations) ? data.restorations : [];
    data = {
      ...data,
      slots,
      restorations: [...restorations, { at: now.toISOString(), cancelledAt: typeof record.at === "string" ? record.at : row?.canceledAt ? new Date(row.canceledAt).toISOString() : null, reinstated: reinstated.length, opened: opened.length }],
    };
    const after = all.map((o) => (reinstated.some((b) => b.offerId === o.id) ? { ...o, status: "accepted" } : o));
    const jobStatus = statusAfterWithdraw(staffingFacts(data, after, { now, includeSlots: true }));

    await tx
      .update(requests)
      .set({
        status: jobStatus,
        canceledAt: null,
        cancelReason: null,
        clientRequestedCancellation: false,
        // Staff's billable / not billable choice belonged to that cancellation: a later one is judged afresh.
        ...(row?.billingStatus === "cancelled_billable" || row?.billingStatus === "cancelled_not_billable" ? { billingStatus: null } : {}),
        data: data as unknown as RequestData,
        updatedAt: now,
      })
      .where(eq(requests.id, requestId));
    return { status: "restored", reinstated, opened, jobStatus };
  });
}

/**
 * What follows a restore: the audit row (ids and counts only), the shared activity entry, a "Job restored" notice and email for each
 * interpreter booked again (no client, place or SRN in the email: lib/lifecycleAlerts.ts), and fresh pages. Never throws.
 */
export async function afterRestore(requestId: string, result: Extract<RestoreResult, { status: "restored" }>, actor: { userId: string | null; userEmail: string | null; label: string }): Promise<void> {
  await writeAuditLog({
    userId: actor.userId,
    userEmail: actor.userEmail,
    action: "job_restored",
    details: `requestId=${requestId}; reinstated=${result.reinstated.length}; reopened=${result.opened.length}; status=${result.jobStatus}`,
  });
  const n = result.reinstated.length;
  const m = result.opened.length;
  await logActivity({ requestId, audience: "shared", kind: "restored", message: "Appointment restored after cancellation", actorLabel: actor.label });
  await logActivity({
    requestId,
    audience: "agency",
    kind: "restored_detail",
    message: `${n} booking${n === 1 ? "" : "s"} restored${m > 0 ? `; ${m} position${m === 1 ? "" : "s"} reopened because the interpreter is no longer free` : ""}`,
    actorLabel: actor.label,
  });
  for (const booking of result.reinstated) {
    await alertInterpreter({ event: "booking_restored", requestId, interpreterId: booking.interpreterId, positionNumber: booking.position, offerId: booking.offerId });
  }
  try {
    for (const path of [`/requests/${requestId}`, "/requests", "/dashboard", "/calendar", "/jobs", "/interpreter-home", "/interpreter-calendar"]) revalidatePath(path);
    revalidatePath("/jobs/[id]", "page");
  } catch (error) {
    logError("afterRestore revalidate", error);
  }
}
