import { and, eq } from "drizzle-orm";
import { formatInTimeZone } from "date-fns-tz";
import { getInterpreterMileage } from "@/app/actions/getInterpreterMileage";
import { db } from "@/db";
import { offers, requests } from "@/db/schema";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import type { MileItem, RelatedJob, TaxMiles } from "@/lib/expenses";
import { logError } from "@/lib/logError";
import type { PersonalJobView } from "@/lib/personalJobs";
import { readPersonalJobs } from "@/lib/personalJobsStore";
import { getIanaZone, resolveRequestTimes } from "@/utils/timezone";

/**
 * Plain server code (not a Server Action): the jobs and miles the Expenses tab draws on, for the interpreter id its CALLER took from the
 * session. Each source fails on its own: a database without the personal-jobs table (0014), or an agency read that breaks, is reported as
 * unavailable, never as zero miles.
 */

const asObject = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const localDay = (iso: string | Date, zone: string): string | null => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : formatInTimeZone(at, getIanaZone(zone), "yyyy-MM-dd");
};

/** An agency booking's local start date, in the job's own zone; null when it has no readable start. */
export function requestDay(row: { createdAt: Date | null; data: unknown }): string | null {
  const { startsAt } = resolveRequestTimes({ createdAt: row.createdAt, data: row.data });
  const zone = asObject(asObject(row.data).details).timeZone;
  return startsAt ? localDay(startsAt, typeof zone === "string" ? zone : "") : null;
}

/** The agency jobs the interpreter accepted (only their own offers). */
export async function readAgencyJobs(interpreterId: string): Promise<RelatedJob[]> {
  const rows = await db
    .select({ requestId: requests.id, title: requests.title, createdAt: requests.createdAt, data: requests.data })
    .from(offers)
    .innerJoin(requests, eq(offers.requestId, requests.id))
    .where(and(eq(offers.interpreterId, interpreterId), eq(offers.status, "accepted")));
  const jobs = new Map<string, RelatedJob>();
  for (const row of rows) {
    const date = requestDay(row);
    if (date) jobs.set(row.requestId, { key: `request:${row.requestId}`, kind: "agency", date, title: row.title });
  }
  return Array.from(jobs.values());
}

export const personalRelatedJobs = (jobs: readonly PersonalJobView[]): RelatedJob[] =>
  jobs.flatMap((job) => {
    const date = localDay(job.startsAt, job.timeZone);
    return date ? [{ key: `job:${job.id}`, kind: "personal" as const, date, title: job.label || job.setting || "Personal job" }] : [];
  });

/** Counted miles of the personal jobs that have ended: an upcoming job has not been driven yet. */
export const completedPersonalMiles = (jobs: readonly PersonalJobView[], nowMs: number): MileItem[] =>
  jobs.flatMap((job) => {
    const date = localDay(job.startsAt, job.timeZone);
    const done = new Date(job.endsAt).getTime() <= nowMs;
    return date && done && job.countedMiles ? [{ date, miles: job.countedMiles }] : [];
  });

export interface ExpenseSources {
  jobs: RelatedJob[];
  miles: TaxMiles;
}

export async function readExpenseSources(interpreterId: string, nowMs: number = Date.now()): Promise<ExpenseSources> {
  const problem = (where: string, err: unknown) => {
    if (isMissingTable(err)) return { status: "not_ready" as const };
    logError(where, err);
    return { status: "error" as const };
  };
  const [personal, agencyJobs, mileage] = await Promise.all([
    readPersonalJobs(interpreterId).then((jobs) => ({ status: "ok" as const, jobs }), (err: unknown) => problem("expenses.personalJobs", err)),
    readAgencyJobs(interpreterId).catch((err: unknown) => {
      logError("expenses.agencyJobs", err);
      return [] as RelatedJob[];
    }),
    // The same figures the Mileage page shows (it reads only the signed-in interpreter's own records).
    getInterpreterMileage().then((m) => ({ status: "ok" as const, entries: m.entries }), (err: unknown) => problem("expenses.agencyMiles", err)),
  ]);

  let agency: TaxMiles["agency"];
  if (mileage.status !== "ok") agency = mileage;
  else {
    const approved: MileItem[] = [];
    const pending: MileItem[] = [];
    for (const entry of mileage.entries) {
      const date = localDay(entry.startsAt, entry.timeZone);
      if (!date) continue;
      if (entry.approvedMiles !== null) approved.push({ date, miles: entry.approvedMiles });
      else pending.push({ date, miles: entry.reportedMiles });
    }
    agency = { status: "ok", approved, pending };
  }

  return {
    jobs: [...(personal.status === "ok" ? personalRelatedJobs(personal.jobs) : []), ...agencyJobs],
    miles: { agency, personal: personal.status === "ok" ? { status: "ok", items: completedPersonalMiles(personal.jobs, nowMs) } : personal },
  };
}
