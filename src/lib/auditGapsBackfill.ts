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

export type AuditGapsOutcome = "fill" | "nothing_to_fill" | "closed" | "no_stored_email";

export interface AuditGapsPlan {
  outcome: AuditGapsOutcome;
  /** Length of the preparation notes that would be written (they are blank now); null when they stay as they are. */
  prepChars: number | null;
  positions: { from: number; to: number } | null;
  patch: { prepNotes?: string; positions?: number };
}

export interface AuditGapsJob {
  status: string;
  canceledAt: Date | null;
  data: Bag;
  /** Staff added or removed a position on this job (request_activity): its positions are theirs. */
  staffChangedPositions: boolean;
}

const NONE = (outcome: AuditGapsOutcome): AuditGapsPlan => ({ outcome, prepChars: null, positions: null, patch: {} });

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
  if (prep && !text(job.data.prepNotes)) patch.prepNotes = prep;
  const want = positionCount(fresh);
  const have = positionCount(job.data);
  const positions = !job.staffChangedPositions && want > have ? { from: have, to: want } : null;
  if (positions) patch.positions = positions.to;

  if (!patch.prepNotes && !positions) return NONE("nothing_to_fill");
  return { outcome: "fill", prepChars: patch.prepNotes ? patch.prepNotes.length : null, positions, patch };
}

export interface AuditGapsRow {
  requestId: string;
  srn: string;
  startsAt: string;
  status: string;
  plan: AuditGapsPlan;
}

const POSITION_KINDS = ["position_added", "position_removed"];

/** Every upcoming, open, email-parsed job (its start at or after `from`), planned. Reads only, in one READ ONLY transaction. */
export async function dryRunAuditGaps(from: Date): Promise<AuditGapsRow[]> {
  const early = new Date(from.getTime() - 24 * 60 * 60 * 1000).toISOString();
  const { jobs, changed } = await db.transaction(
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
      const changed = ids.length === 0 ? [] : await tx.selectDistinct({ requestId: requestActivity.requestId }).from(requestActivity).where(and(inArray(requestActivity.requestId, ids), inArray(requestActivity.kind, POSITION_KINDS)));
      return { jobs, changed };
    },
    { accessMode: "read only" },
  );
  const staffChanged = new Set(changed.map((c) => c.requestId));
  const rows: AuditGapsRow[] = [];
  for (const job of jobs) {
    const data = bag(job.data);
    const startsAt = jobStartOf(job.createdAt, data);
    if (!(new Date(startsAt).getTime() >= from.getTime())) continue;
    const plan = planAuditGapsBackfill({ status: job.status, canceledAt: job.canceledAt, data, staffChangedPositions: staffChanged.has(job.id) });
    rows.push({ requestId: job.id, srn: text(bag(data.intake).odhhSrn), startsAt, status: job.status, plan });
  }
  return rows;
}
