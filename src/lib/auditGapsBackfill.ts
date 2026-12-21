import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { requestActivity, requests } from "@/db/schema";
import { closedJobKind } from "@/lib/closedJob";
import { jobStartOf } from "@/lib/meetingFieldsBackfill";
import { buildDraftData } from "@/lib/odhhDraft";
import { parseIntakeEmail } from "@/lib/odhhEmailParser";
import { parseFormExtras } from "@/lib/odhhFormFields";
import { positionCount, withPositionCount } from "@/lib/positions";
import { logActivity } from "@/lib/requestActivity";

/**
 * The 2026-12-22 parser audit's data follow-up, for upcoming email-parsed jobs created before the parser learned two things:
 *  - the state's Comment belongs in the interpreter's preparation notes (Dec 14): blank preparation notes are filled the way a new job
 *    would fill them;
 *  - "ASL and CDI" asks for two interpreters (Dec 17): a job with fewer positions than its saved email asks for gets the rest.
 * Fill-only: preparation notes staff wrote, and positions staff added or removed, are never touched.
 *
 * A dry run reads in one READ ONLY transaction and writes nothing. --apply (owner, 2026-12-22, after reviewing the dry run) writes each
 * fill under the job's row lock. SERVER ONLY (the planner is pure). HIPAA: results carry ids, SRNs, counts and lengths, never note text.
 */

type Bag = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const bag = (value: unknown): Bag => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Bag) : {});

/** "imported": staff brought the job in by Excel import (its email copy attached); what the email would fill is theirs to decide. */
export type AuditGapsOutcome = "fill" | "nothing_to_fill" | "imported" | "closed" | "no_stored_email";

export interface AuditGapsPlan {
  outcome: AuditGapsOutcome;
  /** Length of the preparation notes that would be written (they are blank now); null when they stay as they are. */
  prepChars: number | null;
  positions: { from: number; to: number } | null;
  patch: { prepNotes?: string; positions?: number };
  /** What the saved email would have filled but a staff edit keeps as it is (notes staff emptied, positions staff changed). */
  keptForStaff: ("prepNotes" | "positions")[];
}

export interface AuditGapsJob {
  status: string;
  canceledAt: Date | null;
  data: Bag;
  /** The field labels of every staff edit on this job ("details_updated" activity, lib/requestChanges.ts), e.g. "Positions". */
  staffEditedFields: readonly string[];
  /** How the job was made: by email intake, or by staff's Excel import ("imported" activity). */
  origin: "email" | "import";
}

/** The labels lib/requestChanges.ts gives these fields in a staff edit's "details_updated" activity. */
const PREP_LABEL = "Appointment notes";
const POSITIONS_LABEL = "Positions";

const NONE = (outcome: AuditGapsOutcome): AuditGapsPlan => ({ outcome, prepChars: null, positions: null, patch: {}, keptForStaff: [] });

/** What the job's saved email gives its blank preparation notes and its positions, read exactly as a new job reads it. Pure. */
export function planAuditGapsBackfill(job: AuditGapsJob): AuditGapsPlan {
  if (closedJobKind({ status: job.status, canceledAt: job.canceledAt, data: job.data })) return NONE("closed");
  const source = bag(job.data.source);
  const raw = text(source.rawContent);
  if (!raw) return NONE("no_stored_email");

  const subject = text(source.subject);
  const parsed = parseIntakeEmail(raw, subject);
  const now = new Date();
  const fresh = buildDraftData({ parsed, extras: parseFormExtras(raw), srn: text(bag(job.data.intake).odhhSrn) || parsed.srn, fromEmail: "", subject, rawContent: raw, contentHash: "", receivedAt: now.toISOString(), warnings: [], startsAt: now, endsAt: now }) as Bag;

  const patch: AuditGapsPlan["patch"] = {};
  const prep = text(fresh.prepNotes);
  // Blank notes staff emptied on purpose stay blank; positions staff changed (or retired) stay theirs; a job staff imported stays theirs.
  const imported = job.origin === "import";
  const keptForStaff: AuditGapsPlan["keptForStaff"] = [];
  if (prep && !text(job.data.prepNotes)) {
    if (imported || job.staffEditedFields.includes(PREP_LABEL)) keptForStaff.push("prepNotes");
    else patch.prepNotes = prep;
  }
  const want = positionCount(fresh);
  const have = positionCount(job.data);
  let positions: AuditGapsPlan["positions"] = null;
  if (want > have) {
    if (imported || job.staffEditedFields.includes(POSITIONS_LABEL) || Array.isArray(job.data.retiredPositions)) keptForStaff.push("positions");
    else positions = { from: have, to: want };
  }
  if (positions) patch.positions = positions.to;

  if (!patch.prepNotes && !positions) return { ...NONE(imported && keptForStaff.length > 0 ? "imported" : "nothing_to_fill"), keptForStaff };
  return { outcome: "fill", prepChars: patch.prepNotes ? patch.prepNotes.length : null, positions, patch, keptForStaff };
}

export interface AuditGapsRow {
  requestId: string;
  srn: string;
  startsAt: string;
  status: string;
  plan: AuditGapsPlan;
  /** The fill was written (--apply only). */
  applied: boolean;
}

const STAFF_KINDS = ["details_updated", "imported"];
type ActivityRow = { requestId: string; kind: string; changes: { field: string }[] | null };

/** The staff signals planAuditGapsBackfill needs, from a job's "details_updated" and "imported" activity. */
function staffSignals(acts: readonly ActivityRow[], id: string): Pick<AuditGapsJob, "staffEditedFields" | "origin"> {
  const mine = acts.filter((a) => a.requestId === id);
  return {
    staffEditedFields: mine.filter((a) => a.kind === "details_updated").flatMap((a) => (a.changes ?? []).map((c) => c.field)),
    origin: mine.some((a) => a.kind === "imported") ? "import" : "email",
  };
}

/**
 * Every upcoming, open, email-parsed job (its start at or after `from`), planned, in one READ ONLY transaction. With `apply`, each job to
 * fill is planned again under its row lock (so a staff edit since the list was read wins) and only its blank prep notes and missing
 * positions are written; a staff-only activity line says so. Nothing is emailed or notified.
 */
export async function runAuditGaps(apply: boolean, from: Date): Promise<AuditGapsRow[]> {
  const early = new Date(from.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const jobColumns = { id: requests.id, status: requests.status, canceledAt: requests.canceledAt, createdAt: requests.createdAt, data: requests.data };
  const { jobs, acts } = await db.transaction(
    async (tx) => {
      const jobs = await tx
        .select(jobColumns)
        .from(requests)
        .where(and(
          isNull(requests.canceledAt),
          sql`${requests.data}->'source' ? 'rawContent'`,
          sql`(coalesce(${requests.data}->'schedule'->>'startsAt', '') >= ${early} OR ${requests.createdAt} >= (${early}::timestamptz AT TIME ZONE 'UTC'))`,
        ));
      const ids = jobs.map((j) => j.id);
      const acts = ids.length === 0 ? [] : await tx.select({ requestId: requestActivity.requestId, kind: requestActivity.kind, changes: requestActivity.changes }).from(requestActivity).where(and(inArray(requestActivity.requestId, ids), inArray(requestActivity.kind, STAFF_KINDS)));
      return { jobs, acts };
    },
    { accessMode: "read only" },
  );
  const rows: AuditGapsRow[] = [];
  for (const job of jobs) {
    const data = bag(job.data);
    const startsAt = jobStartOf(job.createdAt, data);
    if (!(new Date(startsAt).getTime() >= from.getTime())) continue;
    let plan = planAuditGapsBackfill({ status: job.status, canceledAt: job.canceledAt, data, ...staffSignals(acts, job.id) });
    let applied = false;
    if (apply && plan.outcome === "fill") {
      plan = await db.transaction(async (tx) => {
        const [locked] = await tx.select(jobColumns).from(requests).where(eq(requests.id, job.id)).for("update");
        if (!locked) return NONE("closed");
        const lockedActs = await tx.select({ requestId: requestActivity.requestId, kind: requestActivity.kind, changes: requestActivity.changes }).from(requestActivity).where(and(eq(requestActivity.requestId, job.id), inArray(requestActivity.kind, STAFF_KINDS)));
        const fresh = planAuditGapsBackfill({ status: locked.status, canceledAt: locked.canceledAt, data: bag(locked.data), ...staffSignals(lockedActs, job.id) });
        if (fresh.outcome !== "fill") return fresh;
        let next: Bag = { ...bag(locked.data), ...(fresh.patch.prepNotes ? { prepNotes: fresh.patch.prepNotes } : {}) };
        if (fresh.patch.positions) next = withPositionCount(next, fresh.patch.positions);
        await tx.update(requests).set({ data: next as typeof locked.data, updatedAt: new Date() }).where(eq(requests.id, job.id));
        applied = true;
        return fresh;
      });
      if (applied) {
        const fields = [plan.patch.prepNotes ? "preparation notes" : "", plan.patch.positions ? `positions (${plan.positions?.from} to ${plan.positions?.to})` : ""].filter(Boolean).join(", ");
        await logActivity({ requestId: job.id, kind: "form_enriched", audience: "agency", message: `Filled from the state's request form: ${fields}`, actorLabel: "Email intake" });
      }
    }
    rows.push({ requestId: job.id, srn: text(bag(data.intake).odhhSrn), startsAt, status: job.status, plan, applied });
  }
  return rows;
}
