import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { agencyInbox, interpreters, requestActivity, requests, timesheets } from "@/db/schema";
import { parseServiceVerification, sameInterpreterName } from "@/lib/odhhVerificationParser";
import type { TravelCheck } from "@/lib/travelCheck";
import { readTravelWindows } from "@/lib/travelWindows";
import { logActivity } from "@/lib/requestActivity";
import { computeTimes, computeTravelLegs } from "@/lib/verificationTimes";
import { getIanaZone, resolveRequestTimes } from "@/utils/timezone";

/**
 * The state hours reports received before the travel-check fix (918a334) whose travel leg had an impossible AM/PM ("5:00 PM to
 * 6:10 AM") and was dropped without a word. The saved report keeps no raw legs, so each is read again from the Inbox copy of the email,
 * exactly as a new report is read now (lib/verificationTimes.ts computeTravelLegs), and matched to its timesheet.
 *
 * A dry run is one READ ONLY transaction and writes nothing. --apply (owner, 2026-12-22, after reviewing the dry run) adds the checks to
 * `data.travelChecks[timesheetId]` (fill-only) for staff to resolve in Hours review.
 * SERVER ONLY (the planner is pure). HIPAA: results carry ids, SRNs and clock times, never a name or the report's comment.
 */

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Bag) : {});
const str = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);

export interface TravelBackfillSheet {
  id: string;
  status: string;
  /** Matched against the report's interpreter in memory only; never printed. */
  interpreterName: string;
}

export interface TravelBackfillPlan {
  srn: string | null;
  /** "name": the reporting interpreter's timesheet; "only": the job's one timesheet, another name; "none" / "ambiguous": no pick. */
  match: "name" | "only" | "none" | "ambiguous";
  timesheetId: string | null;
  timesheetStatus: string | null;
  checks: TravelCheck[];
  /** Travel legs the timesheet already has (the ones that read). */
  savedLegs: number;
  /** The timesheet already has travel checks: nothing would be added. */
  alreadyChecked: boolean;
}

/** The checks a report would get now, and the timesheet they belong to; null when every leg reads. Pure. */
export function planTravelChecksBackfill(input: { reportText: string; job: { createdAt: Date; data: unknown }; sheets: readonly TravelBackfillSheet[] }): TravelBackfillPlan | null {
  const parsed = parseServiceVerification(input.reportText);
  if (parsed.travel.length === 0) return null;
  const data = bag(input.job.data);
  const details = bag(data.details);
  const zone = getIanaZone(str(details.timeZone) ?? str(details.timezone) ?? str(data.timeZone) ?? str(data.timezone));
  const { startsAt, endsAt } = resolveRequestTimes({ createdAt: input.job.createdAt, data });
  const actual = parsed.startTime && parsed.endTime ? computeTimes(parsed, startsAt, zone) : null;
  const service = actual && typeof actual !== "string" ? { start: actual.start, end: actual.end } : { start: new Date(startsAt), end: new Date(endsAt) };
  const { checks } = computeTravelLegs(parsed, startsAt, zone, service);
  if (checks.length === 0) return null;

  const named = input.sheets.filter((s) => sameInterpreterName(parsed.interpreterName, s.interpreterName));
  const [pick, match]: [TravelBackfillSheet | null, TravelBackfillPlan["match"]] =
    named.length === 1 ? [named[0], "name"] : input.sheets.length === 1 ? [input.sheets[0], "only"] : [null, input.sheets.length === 0 ? "none" : "ambiguous"];
  return {
    srn: parsed.srn,
    match,
    timesheetId: pick?.id ?? null,
    timesheetStatus: pick?.status ?? null,
    checks,
    savedLegs: pick ? readTravelWindows(data, pick.id)?.length ?? 0 : 0,
    // A timesheet whose checks were resolved to none still has its key: it is never planned again.
    alreadyChecked: pick ? pick.id in bag(data.travelChecks) : false,
  };
}

export interface TravelBackfillRow extends TravelBackfillPlan {
  requestId: string;
  receivedAt: string;
  /** The checks were written (--apply only). */
  applied: boolean;
}

/** Activity that shows a job's travel was already checked: added by this backfill, or resolved by staff in Hours review. */
const CHECKED_KINDS = ["travel_check_added", "travel_checked"];

/**
 * Every hours report in the Inbox that names a job, planned; one row per job, timesheet and checks (repeat deliveries collapse). Read in
 * one READ ONLY transaction. With `apply`, each timesheet with no checks yet gets them under the job's row lock, only while it is still
 * "submitted"; a staff-only activity line says so. Nothing is counted as travel, and nothing is emailed or notified.
 */
export async function runTravelChecks(apply: boolean): Promise<TravelBackfillRow[]> {
  const { mails, jobs, sheets, checked } = await db.transaction(
    async (tx) => {
      const mails = await tx
        .select({ requestId: agencyInbox.requestId, bodyText: agencyInbox.bodyText, receivedAt: agencyInbox.receivedAt })
        .from(agencyInbox)
        .where(and(eq(agencyInbox.kind, "hours_report"), isNotNull(agencyInbox.requestId)));
      const ids = Array.from(new Set(mails.map((m) => m.requestId).filter((id): id is string => id !== null)));
      if (ids.length === 0) return { mails, jobs: [], sheets: [], checked: [] };
      const jobs = await tx.select({ id: requests.id, createdAt: requests.createdAt, data: requests.data }).from(requests).where(inArray(requests.id, ids));
      const sheets = await tx
        .select({ id: timesheets.id, requestId: timesheets.requestId, status: timesheets.status, interpreterName: interpreters.name })
        .from(timesheets)
        .innerJoin(interpreters, eq(interpreters.id, timesheets.interpreterId))
        .where(inArray(timesheets.requestId, ids));
      const checked = await tx.select({ requestId: requestActivity.requestId }).from(requestActivity).where(and(inArray(requestActivity.requestId, ids), inArray(requestActivity.kind, CHECKED_KINDS)));
      return { mails, jobs, sheets, checked };
    },
    { accessMode: "read only" },
  );
  const jobById = new Map(jobs.map((j) => [j.id, j]));
  const checkedJobs = new Set(checked.map((c) => c.requestId));
  const rows = new Map<string, TravelBackfillRow>();
  for (const mail of mails.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime())) {
    const job = mail.requestId ? jobById.get(mail.requestId) : undefined;
    if (!job) continue;
    const plan = planTravelChecksBackfill({ reportText: mail.bodyText, job, sheets: sheets.filter((s) => s.requestId === job.id).map((s) => ({ id: s.id, status: s.status, interpreterName: s.interpreterName ?? "" })) });
    if (!plan) continue;
    const key = `${job.id}|${plan.timesheetId}|${JSON.stringify(plan.checks)}`;
    if (!rows.has(key)) rows.set(key, { ...plan, alreadyChecked: plan.alreadyChecked || checkedJobs.has(job.id), requestId: job.id, receivedAt: mail.receivedAt.toISOString(), applied: false });
  }
  const out = Array.from(rows.values());
  if (!apply) return out;
  for (const row of out) {
    const timesheetId = row.timesheetId;
    if (!timesheetId || row.alreadyChecked) continue;
    row.applied = await db.transaction(async (tx) => {
      const [job] = await tx.select({ id: requests.id, data: requests.data }).from(requests).where(eq(requests.id, row.requestId)).for("update");
      const [sheet] = await tx.select({ status: timesheets.status }).from(timesheets).where(eq(timesheets.id, timesheetId));
      const data = bag(job?.data);
      const checks = bag(data.travelChecks);
      if (!job || sheet?.status !== "submitted" || timesheetId in checks) return false;
      const next: Bag = { ...data, travelChecks: { ...checks, [timesheetId]: row.checks } };
      await tx.update(requests).set({ data: next as typeof job.data, updatedAt: new Date() }).where(eq(requests.id, row.requestId));
      return true;
    });
    if (row.applied) await logActivity({ requestId: row.requestId, kind: "travel_check_added", audience: "agency", message: "Travel times on the state's hours report need a check (added from the saved report). Open Hours review.", actorLabel: "Email intake" });
  }
  return out;
}
