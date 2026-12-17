"use server";

import { NOT_ALLOWED_MESSAGE, requireRole } from "@/lib/auth/guards";
import { bookWithAnnouncements } from "@/lib/directBookingFlow";
import type { AssignDirectlyResult } from "@/lib/directBookingFlow";
import { assignInterpreterDirectlySchema } from "@/lib/validation/directAssign";
import type { AssignInterpreterDirectlyInput } from "@/lib/validation/directAssign";

/**
 * "Record past booking" (Josie, 2026-12-17): staff record who worked a job that has already started or ended, so hours, billing and state
 * records can be entered. The same booking core as Directly assign (active roster, one person per job, a filled position refused), with
 * no offer and no emails; an audit row and an activity line are written. A future job is refused: that is Directly assign.
 */
export async function recordPastBooking(input: AssignInterpreterDirectlyInput): Promise<AssignDirectlyResult> {
  let session;
  try {
    session = await requireRole("agency");
  } catch {
    return { success: false, error: NOT_ALLOWED_MESSAGE };
  }
  const parsed = assignInterpreterDirectlySchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Choose who worked this job." };
  const { jobId, interpreterId, positionIndex, clientRequested, travel } = parsed.data;
  return bookWithAnnouncements({ session, jobId, interpreterId, positionIndex, mode: "past", clientRequested, travel });
}
