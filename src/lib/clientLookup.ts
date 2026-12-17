import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { requests } from "@/db/schema";
import type { RequestData } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { logError } from "@/lib/logError";
import { normalizeProviderOne } from "@/lib/providerOne";
import { logActivity } from "@/lib/requestActivity";

/**
 * "Same WA #, same client" (Josie, 2026-12-18): the client's name and date of birth from the most recent previous job with the job's WA #
 * (no separate client table, so no second copy of either). Staff only. Never logged: the audit row and the activity line say only that
 * fields were filled, and how many. SERVER ONLY (pickClient is pure).
 */

export interface PreviousClient {
  name: string;
  /** yyyy-MM-dd, as intake.clientDob stores it. */
  dob: string;
  /** When the job it came from starts (ISO). */
  jobDate: string;
  /** Another earlier job with this WA # has a different name or date of birth: staff should check before filling. */
  disagree: boolean;
}

interface EarlierJob {
  createdAt: Date | string;
  name: string | null;
  dob: string | null;
}

const sameName = (a: string, b: string): boolean => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The most recent earlier job with both a name and a date of birth, and whether any earlier job says otherwise. Pure. */
export function pickClient(rows: readonly EarlierJob[]): PreviousClient | null {
  const sorted = [...rows].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const source = sorted.find((r) => text(r.name) && text(r.dob));
  if (!source) return null;
  const name = text(source.name);
  const dob = text(source.dob);
  const disagree = sorted.some((r) => (text(r.name) !== "" && !sameName(text(r.name), name)) || (text(r.dob) !== "" && text(r.dob) !== dob));
  return { name, dob, jobDate: new Date(source.createdAt).toISOString(), disagree };
}

const MAX_EARLIER_JOBS = 25;

/** The job's WA #, name and date of birth as saved, or null when there is no such job. */
export async function clientFieldsOf(requestId: string): Promise<{ wa: string; name: string; dob: string } | null> {
  const [job] = await db.select({ data: requests.data }).from(requests).where(eq(requests.id, requestId)).limit(1);
  if (!job) return null;
  const data = (job.data ?? {}) as { intake?: { providerOneNumber?: unknown; clientDob?: unknown }; details?: { deafParticipant?: unknown } };
  return { wa: normalizeProviderOne(text(data.intake?.providerOneNumber)), name: text(data.details?.deafParticipant), dob: text(data.intake?.clientDob) };
}

/** The client of the earlier jobs with this WA # (this job left out). Uses requests_provider_one_idx (migration 0026) when present. */
export async function previousClientFor(wa: string, excludeRequestId: string): Promise<PreviousClient | null> {
  if (!wa) return null;
  const rows = await db
    .select({ createdAt: requests.createdAt, name: sql<string | null>`${requests.data} #>> '{details,deafParticipant}'`, dob: sql<string | null>`${requests.data} #>> '{intake,clientDob}'` })
    .from(requests)
    .where(and(sql`${requests.data} #>> '{intake,providerOneNumber}' = ${wa}`, ne(requests.id, excludeRequestId)))
    .orderBy(desc(requests.createdAt))
    .limit(MAX_EARLIER_JOBS);
  return pickClient(rows);
}

/** Writes the name and/or date of birth on the job (only the keys given). */
export async function writeClientFields(requestId: string, fields: { name?: string; dob?: string }): Promise<void> {
  let data = sql`${requests.data}`;
  if (fields.name !== undefined) data = sql`jsonb_set(${data}, '{details}', coalesce(${requests.data} -> 'details', '{}'::jsonb) || jsonb_build_object('deafParticipant', ${fields.name}::text), true)`;
  if (fields.dob !== undefined) data = sql`jsonb_set(${data}, '{intake}', coalesce(${requests.data} -> 'intake', '{}'::jsonb) || jsonb_build_object('clientDob', ${fields.dob}::text), true)`;
  await db.update(requests).set({ data: sql<RequestData>`${data}`, updatedAt: new Date() }).where(eq(requests.id, requestId));
}

/** The audit row and the agency-only activity line for a fill: counts only, never a value. */
export async function recordClientFill(requestId: string, fields: number, source: "intake" | "staff", who: { userId?: string | null; userEmail?: string | null } = {}): Promise<void> {
  await writeAuditLog({ userId: who.userId ?? null, userEmail: who.userEmail ?? null, action: "client_lookup_filled", details: `requestId=${requestId}; fields=${fields}; source=${source}` });
  await logActivity({
    requestId,
    kind: "client_lookup_filled",
    audience: "agency",
    message: `Client ${fields === 2 ? "name and date of birth" : "details"} filled from a previous job with the same WA #`,
    actorLabel: source === "intake" ? "Email intake" : "Agency staff",
  });
}

/**
 * A new job from the state's email: fill the client's name and/or date of birth when they are EMPTY and an earlier job with the same WA #
 * has them, and only when the earlier jobs agree (otherwise staff see the prompt on the job). Never overwrites, never throws. Returns how
 * many fields were filled.
 */
export async function autofillClientFromWa(requestId: string): Promise<number> {
  try {
    const job = await clientFieldsOf(requestId);
    if (!job || !job.wa || (job.name && job.dob)) return 0;
    const match = await previousClientFor(job.wa, requestId);
    if (!match || match.disagree) return 0;
    const fields = { ...(job.name ? {} : { name: match.name }), ...(job.dob ? {} : { dob: match.dob }) };
    const count = Object.keys(fields).length;
    if (count === 0) return 0;
    await writeClientFields(requestId, fields);
    await recordClientFill(requestId, count, "intake");
    return count;
  } catch (err) {
    logError("autofillClientFromWa", err);
    return 0;
  }
}
