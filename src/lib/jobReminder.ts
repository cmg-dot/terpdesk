import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { offers, requests } from "@/db/schema";
import { positionOfOffer } from "@/lib/positions";
import { isVoidedData } from "@/lib/voidReasons";
import { resolveRequestTimes } from "@/utils/timezone";

/**
 * The 24-hour job reminder (Phase 41): which booked interpreters are due one now. The hourly cron (api/cron/job-reminders) emails each
 * once, about a day before the job starts. Ids and times only, no job details. The rule is pure; the loader beside it reads the bookings.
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
  offerCreatedAt: Date;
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

type Loose = Record<string, unknown>;
const asObject = (v: unknown): Loose => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Loose) : {});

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
    const status = (row.status ?? "").toLowerCase();
    if (status.includes("cancel") || status.includes("draft") || isVoidedData(row.data)) continue;

    let startMs: number;
    try {
      startMs = new Date(resolveRequestTimes({ createdAt: row.requestCreatedAt, data: row.data ?? {} }).startsAt).getTime();
    } catch {
      continue;
    }
    if (Number.isNaN(startMs) || startMs <= nowMs || startMs > nowMs + REMINDER_LEAD_MS) continue;
    if (row.offerCreatedAt.getTime() > startMs - REMINDER_LEAD_MS) continue;

    const position = positionOfOffer(asObject(row.data).offerPositions, row.offerId);
    const key = `${row.interpreterId}:${position}`;
    const startsAt = new Date(startMs).toISOString();
    if (asObject(asObject(row.data)[REMINDER_MARKER])[key] === startsAt) continue;
    out.push({ requestId: row.requestId, offerId: row.offerId, interpreterId: row.interpreterId, position, key, startsAt });
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Every booking due a reminder now: accepted offers on requests that are not cancelled. */
export async function loadDueReminders(now: Date = new Date()): Promise<DueReminder[]> {
  const rows = await db
    .select({
      offerId: offers.id, requestId: offers.requestId, interpreterId: offers.interpreterId, status: requests.status,
      offerCreatedAt: offers.createdAt, requestCreatedAt: requests.createdAt, data: requests.data,
    })
    .from(offers)
    .innerJoin(requests, eq(offers.requestId, requests.id))
    .where(and(eq(offers.status, "accepted"), isNull(requests.canceledAt)));
  return findDueReminders(rows, now);
}
