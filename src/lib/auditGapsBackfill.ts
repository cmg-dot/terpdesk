import { and, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { requestActivity, requests } from "@/db/schema";
import { closedJobKind } from "@/lib/closedJob";
import { jobStartOf } from "@/lib/meetingFieldsBackfill";
import { buildDraftData } from "@/lib/odhhDraft";
import { parseIntakeEmail } from "@/lib/odhhEmailParser";
import { parseFormExtras } from "@/lib/odhhFormFields";
import { positionCount } from "@/lib/positions";

/**
 * The 2026-12-22 parser audit's data follow-up, for upcoming email-parsed jobs created before the parser learned two things:
 *  - the state's Comment belongs in the interpreter's preparation notes (Dec 14): blank preparation notes are filled the way a new job
 *    would fill them;
 *  - "ASL and CDI" asks for two interpreters (Dec 17): a job with fewer positions than its saved email asks for gets the rest.
 * Fill-only: preparation notes staff wrote, and positions staff added or removed, are never touched.
 *
 * DRY RUN ONLY for now (owner, 2026-12-22): this module reads in a READ ONLY transaction and writes nothing. An apply step comes only after
 * the owner reviews a dry run. SERVER ONLY (the planner is pure). HIPAA: results carry ids, SRNs, counts and lengths, never note text.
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
}

/** Every upcoming, open, email-parsed job (its start at or after `from`), planned. Reads only, in one READ ONLY transaction. */
export async function dryRunAuditGaps(from: Date): Promise<AuditGapsRow[]> {
  const early = new Date(from.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { jobs, edits } = await db.transaction(
    async (tx) => {
      const jobs = await tx
        .select({ id: requests.id, status: requests.status, canceledAt: requests.canceledAt, createdAt: requests.createdAt, data: requests.data })
        .from(requests)
        .where(and(
          isNull(requests.canceledAt),
          sql`${requests.data}->'source' ? 'rawContent'`,
          sql`(coalesce(${requests.data}->'schedule'->>'startsAt', '') >= ${early} OR ${requests.createdAt} >= (${early}::timestamptz AT TIME ZONE 'UTC'))`,
        ));
      const ids = jobs.map((j) => j.id);
      const edits = ids.length === 0 ? [] : await tx.select({ requestId: requestActivity.requestId, kind: requestActivity.kind, changes: requestActivity.changes }).from(requestActivity).where(and(inArray(requestActivity.requestId, ids), inArray(requestActivity.kind, ["details_updated", "imported"])));
      return { jobs, edits };
    },
    { accessMode: "read only" },
  );
  const edited = new Map<string, string[]>();
  const imported = new Set(edits.filter((e) => e.kind === "imported").map((e) => e.requestId));
  for (const e of edits) if (e.kind === "details_updated") edited.set(e.requestId, [...(edited.get(e.requestId) ?? []), ...(e.changes ?? []).map((c) => c.field)]);
  const rows: AuditGapsRow[] = [];
  for (const job of jobs) {
    const data = bag(job.data);
    const startsAt = jobStartOf(job.createdAt, data);
    if (!(new Date(startsAt).getTime() >= from.getTime())) continue;
    const plan = planAuditGapsBackfill({ status: job.status, canceledAt: job.canceledAt, data, staffEditedFields: edited.get(job.id) ?? [], origin: imported.has(job.id) ? "import" : "email" });
    rows.push({ requestId: job.id, srn: text(bag(data.intake).odhhSrn), startsAt, status: job.status, plan });
  }
  return rows;
}
