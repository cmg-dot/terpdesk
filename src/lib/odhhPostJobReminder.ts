import { resolveRequestTimes } from "@/utils/timezone";

/**
 * Which ODHH bookings get the post-job reminder on this run (api/cron/odhh-reminders): each booked interpreter once per job, after its
 * scheduled end and within the look-back window, including bookings cancelled with a billable outcome (marked by markBillableCancelled,
 * lib/hoursOverdue.ts) whose cancellation is reported on the state's form. Pure.
 */

export interface OdhhReminderRow {
  requestId: string;
  interpreterId: string;
  createdAt: Date;
  data: unknown;
  title: string | null;
  cancelledBillable: boolean;
}

const isOdhhProgram = (data: unknown): boolean => {
  const d = (data ?? {}) as { intake?: { program?: string }; program?: string };
  const program = String(d.intake?.program ?? d.program ?? "");
  return program === "WA ODHH" || program === "wa_odhh";
};

export function odhhPostJobDue<T extends OdhhReminderRow>(rows: readonly T[], nowMs: number, earliestEndMs: number, max: number): { jobs: { requestId: string; interpreterId: string; cancelled: boolean; row: T }[]; bookedOn: Map<string, number> } {
  // How many interpreters are booked on each job: a team job needs a state report for each of them.
  const bookedOn = new Map<string, number>();
  for (const key of Array.from(new Set(rows.map((row) => `${row.requestId}:${row.interpreterId}`)))) {
    const requestId = key.slice(0, key.indexOf(":"));
    bookedOn.set(requestId, (bookedOn.get(requestId) ?? 0) + 1);
  }
  const jobs: { requestId: string; interpreterId: string; cancelled: boolean; row: T }[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const key = `${row.requestId}:${row.interpreterId}`;
    if (seen.has(key) || !isOdhhProgram(row.data)) continue;
    seen.add(key);
    const sent = ((row.data ?? {}) as { odhhRemindersSent?: Record<string, string> }).odhhRemindersSent ?? {};
    if (sent[row.interpreterId]) continue;
    let endMs = NaN;
    try {
      endMs = new Date(resolveRequestTimes({ createdAt: row.createdAt, data: row.data }).endsAt).getTime();
    } catch {
      continue;
    }
    if (Number.isNaN(endMs) || endMs > nowMs || endMs < earliestEndMs) continue;
    jobs.push({ requestId: row.requestId, interpreterId: row.interpreterId, cancelled: row.cancelledBillable, row });
    if (jobs.length >= max) break;
  }
  return { jobs, bookedOn };
}
