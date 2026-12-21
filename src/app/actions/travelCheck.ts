"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { requests, timesheets } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { logError } from "@/lib/logError";
import { lockRequestForPosition } from "@/lib/positionClaim";
import { logActivity } from "@/lib/requestActivity";
import { CHECK_GONE_MESSAGE, planTravelCheck } from "@/lib/travelCheck";
import type { TravelCheck } from "@/lib/travelCheck";
import type { TravelWindow } from "@/lib/travelWindows";
import { getIanaZone } from "@/utils/timezone";

/**
 * Hours review's "Check travel times": a travel leg on the state's hours report whose AM/PM cannot be right is kept for staff
 * (lib/travelCheck.ts). Staff confirm the likely correction (or their own times), or leave the leg out. Never applied without them.
 * AGENCY ONLY. Runs under a row lock on the job; audited with ids only, and an agency-only activity line.
 */

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), requestId: z.string().uuid(), timesheetId: z.string().uuid(), index: z.number().int().min(0).max(3), start: z.string().regex(CLOCK), end: z.string().regex(CLOCK) }),
  z.object({ action: z.literal("dismiss"), requestId: z.string().uuid(), timesheetId: z.string().uuid(), index: z.number().int().min(0).max(3) }),
]);

export type TravelCheckResult = { success: true; travelWindows: TravelWindow[]; travelChecks: TravelCheck[] } | { success: false; error: string };

type Loose = Record<string, unknown>;
const asLoose = (value: unknown): Loose => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : {});

export async function resolveTravelCheck(input: unknown): Promise<TravelCheckResult> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Enter a start and an end time for the travel." };
  const { requestId, timesheetId, index } = parsed.data;
  const decision = parsed.data.action === "save" ? { action: "save" as const, start: parsed.data.start, end: parsed.data.end } : { action: "dismiss" as const };

  try {
    const outcome = await db.transaction(async (tx) => {
      const locked = await lockRequestForPosition(tx, requestId);
      if (!locked) return { ok: false as const, error: CHECK_GONE_MESSAGE };
      const [sheet] = await tx
        .select({ id: timesheets.id, travelStart: timesheets.travelStartTime })
        .from(timesheets)
        .where(and(eq(timesheets.id, timesheetId), eq(timesheets.requestId, requestId)))
        .limit(1);
      if (!sheet) return { ok: false as const, error: CHECK_GONE_MESSAGE };
      const data = asLoose(locked.data);
      const details = asLoose(data.details);
      const zone = getIanaZone((details.timeZone ?? details.timezone ?? data.timeZone ?? data.timezone) as string | undefined);
      const plan = planTravelCheck(data, timesheetId, index, decision, zone);
      if (!plan.ok) return plan;

      const travelWindows = { ...asLoose(data.travelWindows), ...(plan.windows.length > 0 ? { [timesheetId]: plan.windows } : {}) };
      const travelChecks = { ...asLoose(data.travelChecks) };
      if (plan.checks.length > 0) travelChecks[timesheetId] = plan.checks;
      else delete travelChecks[timesheetId];
      await tx.update(requests).set({ data: { ...data, travelWindows, travelChecks } as never, updatedAt: new Date() }).where(eq(requests.id, requestId));
      // The timesheet row holds one window (the first leg): filled only when it had none.
      if (plan.added && sheet.travelStart === null) {
        await tx
          .update(timesheets)
          .set({ travelStartTime: new Date(plan.windows[0].start), travelEndTime: new Date(plan.windows[0].end), updatedAt: new Date() })
          .where(and(eq(timesheets.id, timesheetId), isNull(timesheets.travelStartTime)));
      }
      return plan;
    });
    if (!outcome.ok) return { success: false, error: outcome.error };

    await writeAuditLog({ userId: session.user.id ?? null, userEmail: session.user.email ?? null, action: "travel_check_resolved", details: `requestId=${requestId}; timesheetId=${timesheetId}; action=${decision.action}` });
    await logActivity({
      requestId,
      kind: "travel_checked",
      audience: "agency",
      message: decision.action === "save" ? "Travel leg from the hours report confirmed by staff" : "Travel leg from the hours report left out by staff",
      actorLabel: "Agency staff",
    });
    for (const path of ["/hours-review", `/requests/${requestId}`, "/billing"]) revalidatePath(path);
    return { success: true, travelWindows: outcome.windows, travelChecks: outcome.checks };
  } catch (error) {
    logError("resolveTravelCheck", error);
    return { success: false, error: "We could not save that. Please try again." };
  }
}
