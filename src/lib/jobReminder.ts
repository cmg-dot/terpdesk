import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { offers, requests } from "@/db/schema";
import type { RequestData } from "@/db/schema";
import { positionOfOffer } from "@/lib/positions";
import { isVoidedData } from "@/lib/voidReasons";
import { resolveRequestTimes } from "@/utils/timezone";

/**
 * The 24-hour job reminder (Phase 41; hardened 2026-12-14): which booked interpreters are due one now, and the once-only claim. The hourly
 * cron (api/cron/job-reminders) emails each once, about a day before the job starts. Ids and times only, no job details.
 */

export const REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;
/**
 * Where the once-only marker lives in `requests.data`: { "<interpreterId>:<position>": the start (UTC ISO) it reminded for }. Keeping the
 * start, not just "sent", means a job moved to another time after its reminder is reminded again before the new time.
 */
export const REMINDER_MARKER = "jobReminderSent";

/** The fields of an accepted booking the rule reads. */
export interface ReminderBooking {
  offerId: string;
  requestId: string;
  interpreterId: string;
  /** The request's status. */
  status: string;
  /**
   * When the booking was made: `offers.updated_at`, which every accept path sets on acceptance and every insert of an accepted offer sets
   * (owner, 2026-12-14). Later writes only move an offer away from accepted (tests/hours/offerWriters.test.ts keeps that true).
   */
  bookedAt: Date;
  requestCreatedAt: Date;
  data: unknown;
}

export interface DueReminder {
  requestId: string;
  offerId: string;
  interpreterId: string;
  position: number;
  /** The marker key: "<interpreterId>:<position>", so each person on a team job gets their own reminder. */
  key: string;
  /** UTC ISO instant. */
  startsAt: string;
}

/** The request row a successful claim returns, for the re-check and the email. */
export interface ClaimedJob {
  title: string;
  status: string;
  createdAt: Date;
  data: unknown;
}

type Loose = Record<string, unknown>;
const asObject = (v: unknown): Loose => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Loose) : {});

/** Cancelled, draft or voided: never reminded. */
const isClosed = (status: string | null | undefined, data: unknown): boolean => {
  const s = (status ?? "").toLowerCase();
  return s.includes("cancel") || s.includes("draft") || isVoidedData(data);
};

/** The job's start in ms (the app's own rule), or NaN when it can't be read. */
const startOf = (createdAt: Date, data: unknown): number => {
  try {
    return new Date(resolveRequestTimes({ createdAt, data: data ?? {} }).startsAt).getTime();
  } catch {
    return NaN;
  }
};

/**
 * The bookings among `rows` due a reminder at `now`: starting within the next 24 hours (not yet started), booked at least 24 hours
 * ahead (a later booking has just had its confirmation), not cancelled, draft or voided, and not already reminded. Soonest first.
 */
export function findDueReminders(rows: readonly ReminderBooking[], now: Date): DueReminder[] {
  const out: DueReminder[] = [];
  const seen = new Set<string>();
  const nowMs = now.getTime();
  for (const row of rows) {
    if (seen.has(row.offerId)) continue;
    seen.add(row.offerId);
    if (isClosed(row.status, row.data)) continue;

    const startMs = startOf(row.requestCreatedAt, row.data);
    if (Number.isNaN(startMs) || startMs <= nowMs || startMs > nowMs + REMINDER_LEAD_MS) continue;
    if (row.bookedAt.getTime() > startMs - REMINDER_LEAD_MS) continue;

    const position = positionOfOffer(asObject(row.data).offerPositions, row.offerId);
    const key = `${row.interpreterId}:${position}`;
    const startsAt = new Date(startMs).toISOString();
    if (asObject(asObject(row.data)[REMINDER_MARKER])[key] === startsAt) continue;
    out.push({ requestId: row.requestId, offerId: row.offerId, interpreterId: row.interpreterId, position, key, startsAt });
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/**
 * The claimed row, re-checked just before sending: still open (not cancelled, draft or voided), still starting at the time this reminder is
 * for, and not started yet. The marker is ignored: the claim has just written it.
 */
export function stillDue(job: ClaimedJob, item: DueReminder, now: Date): boolean {
  if (isClosed(job.status, job.data)) return false;
  const startMs = startOf(job.createdAt, job.data);
  return !Number.isNaN(startMs) && startMs > now.getTime() && new Date(startMs).toISOString() === item.startsAt;
}

/**
 * The SQL pre-filter's view of a job's start (owner, 2026-12-14): it may only ever keep extra rows, never drop one the JS rule would pick.
 * It reads the first filled-in field of `data.customStartsAt`, `data.startsAt` (the order resolveRequestTimes uses) and turns it into a time
 * only when it is a complete ISO instant with Z or an offset, and a day from 01 to 28. Anything else is NULL ("unknown", kept): no offset
 * (JS reads it in the server's zone), the 29th to 31st (Postgres throws on April 31 where JS rolls over), a malformed value, a number.
 */
const ISO_INSTANT = "^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|1\\d|2[0-8])T([01]\\d|2[0-3]):[0-5]\\d(:[0-5]\\d(\\.\\d{1,6})?)?(Z|[+-](0\\d|1[0-4]):?[0-5]\\d)$";
const field = (name: "customStartsAt" | "startsAt") => sql`(${requests.data} -> ${sql.raw(`'${name}'`)})`;
/** Filled in the way JS `||` reads it: present, and not null, "", false or 0. */
const filled = (v: ReturnType<typeof field>) => sql`(${v} IS NOT NULL AND ${v} NOT IN ('null'::jsonb, '""'::jsonb, 'false'::jsonb, '0'::jsonb))`;
const instant = (v: ReturnType<typeof field>) =>
  sql`CASE WHEN jsonb_typeof(${v}) = 'string' AND (${v} #>> '{}') ~ ${ISO_INSTANT}::text THEN (${v} #>> '{}')::timestamptz END`;
const SQL_START = sql`(CASE WHEN ${filled(field("customStartsAt"))} THEN ${instant(field("customStartsAt"))}
  WHEN ${filled(field("startsAt"))} THEN ${instant(field("startsAt"))} END)`;
/** One hour of slack on each side; the JS rule decides exactly. */
const SLACK_MS = 60 * 60 * 1000;

/** Accepted offers on requests that are not cancelled, starting around the next 24 hours or at an unknown time, without the saved email. */
export async function loadBookings(now: Date): Promise<ReminderBooking[]> {
  const from = new Date(now.getTime() - SLACK_MS).toISOString();
  const to = new Date(now.getTime() + REMINDER_LEAD_MS + SLACK_MS).toISOString();
  return db
    .select({
      offerId: offers.id, requestId: offers.requestId, interpreterId: offers.interpreterId, status: requests.status,
      bookedAt: offers.updatedAt, requestCreatedAt: requests.createdAt, data: sql<unknown>`(${requests.data} - 'source')`,
    })
    .from(offers)
    .innerJoin(requests, eq(offers.requestId, requests.id))
    .where(and(
      eq(offers.status, "accepted"),
      isNull(requests.canceledAt),
      sql`(${SQL_START} IS NULL OR (${SQL_START} > ${from}::timestamptz AND ${SQL_START} <= ${to}::timestamptz))`,
    ));
}

/** Every booking due a reminder now. */
export async function loadDueReminders(now: Date = new Date()): Promise<DueReminder[]> {
  return findDueReminders(await loadBookings(now), now);
}

/**
 * Claims the reminder in one UPDATE, which also checks the booking is still live: the request is not cancelled, the offer is still accepted
 * for this interpreter on this request, and the marker is not already this start (so overlapping runs can't both send). A cancel holding
 * the row makes it wait, then re-check the cancelled row. Returns the fresh row, or null when the claim was lost or the booking ended.
 */
export async function claimReminder(item: DueReminder): Promise<ClaimedJob | null> {
  const [row] = await db
    .update(requests)
    .set({
      data: sql<RequestData>`jsonb_set(coalesce(${requests.data}, '{}'::jsonb), '{jobReminderSent}',
        coalesce(${requests.data}->'jobReminderSent', '{}'::jsonb) || jsonb_build_object(${item.key}::text, ${item.startsAt}::text))`,
    })
    .where(and(
      eq(requests.id, item.requestId),
      isNull(requests.canceledAt),
      sql`EXISTS (SELECT 1 FROM ${offers} WHERE ${offers.id} = ${item.offerId} AND ${offers.requestId} = ${requests.id}
        AND ${offers.interpreterId} = ${item.interpreterId} AND ${offers.status} = 'accepted')`,
      sql`(${requests.data}->'jobReminderSent'->>${item.key}::text) IS DISTINCT FROM ${item.startsAt}::text`,
    ))
    .returning({ title: requests.title, status: requests.status, createdAt: requests.createdAt, data: requests.data });
  return row ?? null;
}

/** Gives the claim back, so the next run can try again. Only this booking's key is removed. */
export async function releaseReminder(item: DueReminder): Promise<void> {
  await db
    .update(requests)
    .set({ data: sql<RequestData>`jsonb_set(${requests.data}, '{jobReminderSent}', coalesce(${requests.data}->'jobReminderSent', '{}'::jsonb) - ${item.key}::text)` })
    .where(eq(requests.id, item.requestId));
}
