import { interpreterJobView } from "@/lib/interpreterJobData";
import type { InterpreterCancellation } from "@/lib/interpreterCancellation";
import { requestWhere } from "@/lib/requestSummary";

/** The ODHH Verification Form's "Cancelled by" choices. Only "Client" is ever recorded today (staff's "Client requested" tick). */
export type OdhhCancelledBy = "Client" | "DSHS/State Employee" | "Service/Medical Provider";

/**
 * What the interpreter copies into the ODHH Verification Form for a billable cancelled State job (Josie, 2026-12-21): the Service
 * Request ID, where the job was (worded as staff see it: the facility, street address, building, floor and room in person; "Virtual" and
 * the platform when virtual) and who cancelled, when the record says. The date and times are the job's own schedule, already sent.
 * Built from the "offer" allowlist (lib/interpreterJobData.ts), so the meeting link, passcode, client, contact, parking and notes can never be in it.
 * Null for anything else: not billable, no verdict (voided or returned), or not a State job.
 */
export interface OdhhCancellationReport {
  srn: string | null;
  place: string;
  cancelledBy: OdhhCancelledBy | null;
}

export function odhhCancellationReport(req: { data: unknown; clientRequestedCancellation: boolean }, verdict: InterpreterCancellation | null, isStateJob: boolean): OdhhCancellationReport | null {
  if (!isStateJob || verdict?.billable !== true) return null;
  const view = interpreterJobView(req.data, "offer");
  const place = requestWhere({ isVirtual: view.isVirtual, platform: view.platform, onsite: view.onsite }).text;
  return { srn: view.data.intake.odhhSrn ?? null, place, cancelledBy: req.clientRequestedCancellation ? "Client" : null };
}
