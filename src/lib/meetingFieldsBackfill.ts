import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { buildDraftData } from "@/lib/odhhDraft";
import { parseIntakeEmail } from "@/lib/odhhEmailParser";
import { parseFormExtras } from "@/lib/odhhFormFields";
import { MAX_FIELD_LENGTH } from "@/lib/odhhText";
import { logActivity } from "@/lib/requestActivity";
import { isVoidedData } from "@/lib/voidReasons";
import { resolveRequestTimes } from "@/utils/timezone";

/**
 * Repairs the meeting fields of upcoming email-parsed jobs (production audit, 2026-12-15): a meeting link saved cut at 300 characters (the
 * old short-field cap), and a link, meeting ID or passcode left blank by an older parser. The fields are read again from the email saved
 * on the job (`source.rawContent`) exactly as a new job reads it. Never changed: a value staff wrote (a link that is not the email's own,
 * cut or whole; a meeting ID or passcode already there), the format, and anything outside those four fields. When staff put in a link of
 * their own, no meeting ID or passcode is taken from the email either (it may belong to another meeting).
 *
 * A DRY RUN (apply = false) reads in READ ONLY transactions and writes nothing. APPLY re-plans each job under its row lock and merges only
 * the changed keys into `data.details`. SERVER ONLY. HIPAA: results carry ids, field names and lengths, never a link or a code.
 */

type Bag = Record<string, unknown>;
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const bag = (value: unknown): Bag => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Bag) : {});

export type MeetingField = "meetingLink" | "virtualLink" | "meetingId" | "passcode";
export type MeetingBackfillOutcome = "repair" | "nothing_to_repair" | "staff_link_differs" | "closed" | "no_stored_email";
export interface FieldChange {
  field: MeetingField;
  /** Length before (0 = blank) and after. */
  from: number;
  to: number;
}
export interface MeetingBackfillPlan {
  outcome: MeetingBackfillOutcome;
  changes: FieldChange[];
  /** The keys to merge into `data.details`. */
  patch: Partial<Record<MeetingField, string>>;
}

const NONE = (outcome: MeetingBackfillOutcome): MeetingBackfillPlan => ({ outcome, changes: [], patch: {} });

/** What the job's saved email gives its meeting fields, or why the job is left alone. Pure. */
export function planMeetingBackfill(job: { status: string; canceled: boolean; data: Bag }): MeetingBackfillPlan {
  if (job.canceled || /cancel/i.test(job.status) || isVoidedData(job.data)) return NONE("closed");
  const source = bag(job.data.source);
  const raw = text(source.rawContent);
  if (!raw) return NONE("no_stored_email");

  const subject = text(source.subject);
  const parsed = parseIntakeEmail(raw, subject);
  const now = new Date();
  const form = buildDraftData({ parsed, extras: parseFormExtras(raw), srn: text(bag(job.data.intake).odhhSrn) || parsed.srn, fromEmail: "", subject, rawContent: raw, contentHash: "", receivedAt: now.toISOString(), warnings: [], startsAt: now, endsAt: now });
  const fresh = bag(form.details);
  const link = text(fresh.meetingLink);
  if (!link) return NONE("nothing_to_repair");

  const details = bag(job.data.details);
  // A stored link is the email's own when it is the same, or that link cut at exactly the old cap; anything else is staff's.
  const emailsOwn = (stored: string): boolean => stored === link || (stored.length === MAX_FIELD_LENGTH && link.length > stored.length && link.startsWith(stored));
  const stored = { meetingLink: text(details.meetingLink), virtualLink: text(details.virtualLink) };
  if ((stored.meetingLink && !emailsOwn(stored.meetingLink)) || (stored.virtualLink && !emailsOwn(stored.virtualLink))) return NONE("staff_link_differs");

  const patch: MeetingBackfillPlan["patch"] = {};
  const changes: FieldChange[] = [];
  const set = (field: MeetingField, before: string, after: string) => {
    patch[field] = after;
    changes.push({ field, from: before.length, to: after.length });
  };
  for (const field of ["meetingLink", "virtualLink"] as const) if (stored[field] !== link) set(field, stored[field], link);
  for (const field of ["meetingId", "passcode"] as const) {
    const value = text(fresh[field]);
    if (value && !text(details[field])) set(field, "", value);
  }
  return changes.length > 0 ? { outcome: "repair", changes, patch } : NONE("nothing_to_repair");
}

/** The job's start (UTC ISO) by the app's own rule: an older job keeps it only in created_at, a newer one in its data too. Pure. */
export const jobStartOf = (createdAt: Date, data: Bag): string => resolveRequestTimes({ createdAt, data }).startsAt;

/** The candidate pre-filter's slack: it may only keep extra jobs; jobStartOf decides exactly. */
const SLACK_MS = 24 * 60 * 60 * 1000;

export interface MeetingBackfillRow {
  requestId: string;
  srn: string;
  startsAt: string;
  outcome: MeetingBackfillOutcome;
  changes: FieldChange[];
}

/** Every upcoming, open job with a saved email (its start at or after `from`), planned; with `apply`, the repairs are saved. */
export async function backfillMeetingFields(apply: boolean, from: Date): Promise<MeetingBackfillRow[]> {
  const jobColumns = { id: requests.id, status: requests.status, canceledAt: requests.canceledAt, createdAt: requests.createdAt, data: requests.data };
  const early = new Date(from.getTime() - SLACK_MS).toISOString();
  // One read of every candidate, in a READ ONLY transaction: the dry run never does anything else. A job counts when either place its start
  // may live (schedule.startsAt, or created_at, which every email job is created with) is near or after `from`; jobStartOf then decides.
  const candidates = await db.transaction(
    (tx) =>
      tx
        .select(jobColumns)
        .from(requests)
        .where(and(
          isNull(requests.canceledAt),
          sql`${requests.data}->'source' ? 'rawContent'`,
          sql`(coalesce(${requests.data}->'schedule'->>'startsAt', '') >= ${early} OR ${requests.createdAt} >= (${early}::timestamptz AT TIME ZONE 'UTC'))`,
        )),
    { accessMode: "read only" },
  );

  const rows: MeetingBackfillRow[] = [];
  for (const candidate of candidates) {
    const data = bag(candidate.data);
    const startsAt = jobStartOf(candidate.createdAt, data);
    if (!(new Date(startsAt).getTime() >= from.getTime())) continue;
    let plan = planMeetingBackfill({ status: candidate.status, canceled: candidate.canceledAt !== null, data });
    if (apply && plan.outcome === "repair") {
      // The row is locked and planned again as it stands now, so a value written since the list was read is respected.
      plan = await db.transaction(async (tx) => {
        const [job] = await tx.select(jobColumns).from(requests).where(eq(requests.id, candidate.id)).for("update");
        if (!job) return NONE("closed");
        const fresh = planMeetingBackfill({ status: job.status, canceled: job.canceledAt !== null, data: bag(job.data) });
        if (fresh.outcome === "repair") {
          await tx
            .update(requests)
            .set({ data: sql`jsonb_set(${requests.data}, '{details}', coalesce(${requests.data}->'details', '{}'::jsonb) || ${JSON.stringify(fresh.patch)}::jsonb)`, updatedAt: new Date() })
            .where(eq(requests.id, candidate.id));
        }
        return fresh;
      });
      if (plan.outcome === "repair") {
        const fields = Array.from(new Set(plan.changes.map((c) => (c.field === "virtualLink" ? "meetingLink" : c.field)))).join(", ");
        await logActivity({ requestId: candidate.id, kind: "form_enriched", audience: "agency", message: `Filled from the state's request form: ${fields}`, actorLabel: "Email intake" });
      }
    }
    rows.push({ requestId: candidate.id, srn: text(bag(data.intake).odhhSrn), startsAt, outcome: plan.outcome, changes: plan.changes });
  }
  return rows.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}
