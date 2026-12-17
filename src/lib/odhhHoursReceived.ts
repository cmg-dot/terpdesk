/**
 * Whether the state already has an ODHH job's hours, so the interpreter's post-job "submit your ODHH hours" email is not needed (Josie,
 * 2026-12-17). The hours are in when staff marked them received (`intake.odhhHoursReceived`), or when the state's reports cover everyone
 * booked: a report waiting on the job for staff to pick the interpreter (`pendingVerifications`) plus the hours reports in the Inbox with
 * the job's SRN. On a team job one report may be the teammate's, so one report is not enough for two people. Pure.
 */

type Loose = Record<string, unknown>;
const asLoose = (value: unknown): Loose => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : {});

export const hoursMarkedReceived = (data: unknown): boolean => asLoose(asLoose(data).intake).odhhHoursReceived === true;

export function stateHoursReported(p: { data: unknown; bookedCount: number; inboxReports: number }): boolean {
  if (hoursMarkedReceived(p.data)) return true;
  const waiting = asLoose(p.data).pendingVerifications;
  const reports = (Array.isArray(waiting) ? waiting.length : 0) + Math.max(0, p.inboxReports);
  return reports > 0 && reports >= Math.max(1, p.bookedCount);
}
