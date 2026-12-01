import { and, eq, gt, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { availabilityExceptions, availabilityRules, busyBlocks, interpreterProfiles, interpreters, offers, requests } from "@/db/schema";
import { isCancelledStatus } from "@/lib/availability/fitRules";
import type { BookingRow } from "@/lib/availability/fitRules";
import { resolveInterpreterIds } from "@/lib/availability/ids";
import { personalJobWindowsFor } from "@/lib/availability/personalJobBlocks";
import { summarizeAvailability } from "@/lib/availabilitySummary";
import type { DaySpan } from "@/lib/availabilitySummary";
import { ensureDisplayNameColumns, interpreterDisplayName } from "@/lib/displayName";
import { getIanaZone, resolveRequestTimes } from "@/utils/timezone";

/**
 * Everything a shared open-times page may know about an interpreter. Plain server code (not a Server Action): callers pass an
 * interpreter id they took from a share link's row or from the session. Only times are read, never a label, title or place, and only
 * open spans come out: a day off, hours not offered and a booked day all look the same. Any read that fails throws, so a calendar is
 * never shown with something missing from it.
 */

export const SHARE_WINDOW_DAYS = 28;
const DAY_MS = 86_400_000;
/** A booking with an unreadable time is only ignored when every time that can be read on it is at least this far back. */
const CLEARLY_PAST_MS = 48 * 3_600_000;

export interface OpenDay {
  date: string;
  label: string;
  tzAbbr: string;
  open: DaySpan[];
}

export interface OpenTimes {
  name: string;
  zone: string;
  /** When the link stops working (ISO). */
  expiresAt: string;
  days: OpenDay[];
}

/** The display name (preferred name, otherwise the account name) and calendar zone. Null when there is no such interpreter. */
export async function readViewerIdentity(interpreterId: string): Promise<{ name: string; zone: string } | null> {
  await ensureDisplayNameColumns();
  const [row] = await db.select({ name: interpreterDisplayName }).from(interpreters).where(eq(interpreters.id, interpreterId)).limit(1);
  if (!row) return null;
  const ids = await resolveInterpreterIds(interpreterId);
  const [profile] = await db.select({ timeZone: interpreterProfiles.timeZone }).from(interpreterProfiles).where(inArray(interpreterProfiles.interpreterId, ids)).limit(1);
  return { name: row.name, zone: getIanaZone(profile?.timeZone ?? "America/Los_Angeles") };
}

export async function hasWeeklyHours(interpreterId: string): Promise<boolean> {
  const ids = await resolveInterpreterIds(interpreterId);
  const rows = await db.select({ id: availabilityRules.id }).from(availabilityRules).where(inArray(availabilityRules.interpreterId, ids)).limit(1);
  return rows.length > 0;
}

/** The times of the accepted jobs that are not cancelled. Throws when one that may still matter cannot be worked out. */
function bookedWindows(rows: readonly BookingRow[], now: Date): { requestId: string; startsAt: Date; endsAt: Date }[] {
  return rows.flatMap((row) => {
    if (isCancelledStatus(row.reqStatus)) return [];
    const times = resolveRequestTimes({ createdAt: row.reqCreatedAt, data: row.reqData });
    const startsAt = new Date(times.startsAt);
    const endsAt = new Date(times.endsAt);
    // False for an unreadable (NaN) time and for an end that is not after the start.
    if (endsAt.getTime() > startsAt.getTime()) return [{ requestId: row.requestId, startsAt, endsAt }];
    const longAgo = now.getTime() - CLEARLY_PAST_MS;
    const readable = [startsAt.getTime(), endsAt.getTime()].filter((time) => !Number.isNaN(time));
    // One recent or upcoming time means it may still matter (a mistyped year must not open up a booked day).
    if (readable.length > 0 && readable.every((time) => time < longAgo)) return [];
    throw new Error("a booking's time cannot be worked out");
  });
}

/** The next four weeks, from the interpreter's own today. */
export async function readOpenDays(interpreterId: string, zone: string, now: Date): Promise<OpenDay[]> {
  const ids = await resolveInterpreterIds(interpreterId);
  const windowEnd = new Date(now.getTime() + (SHARE_WINDOW_DAYS + 1) * DAY_MS);
  const [rules, exceptions, busy, accepted, personal] = await Promise.all([
    db
      .select({ weekday: availabilityRules.weekday, startMinute: availabilityRules.startMinute, endMinute: availabilityRules.endMinute })
      .from(availabilityRules)
      .where(inArray(availabilityRules.interpreterId, ids)),
    db
      .select({ onDate: availabilityExceptions.onDate, available: availabilityExceptions.available, startMinute: availabilityExceptions.startMinute, endMinute: availabilityExceptions.endMinute })
      .from(availabilityExceptions)
      .where(inArray(availabilityExceptions.interpreterId, ids)),
    db
      .select({ startsAt: busyBlocks.startsAt, endsAt: busyBlocks.endsAt })
      .from(busyBlocks)
      .where(and(inArray(busyBlocks.interpreterId, ids), gt(busyBlocks.endsAt, now), lt(busyBlocks.startsAt, windowEnd))),
    db
      .select({ requestId: offers.requestId, reqStatus: requests.status, reqData: requests.data, reqCreatedAt: requests.createdAt })
      .from(offers)
      .innerJoin(requests, eq(offers.requestId, requests.id))
      .where(and(eq(offers.interpreterId, interpreterId), eq(offers.status, "accepted"))),
    personalJobWindowsFor(ids, now, windowEnd),
  ]);
  const days = summarizeAvailability(
    { timeZone: zone, rules, exceptions, busy: [...busy, ...personal.map((p) => ({ startsAt: p.startsAt, endsAt: p.endsAt }))], booked: bookedWindows(accepted, now) },
    now,
    SHARE_WINDOW_DAYS,
  );
  return days.map((day) => ({ date: day.date, label: day.label, tzAbbr: day.tzAbbr, open: day.free }));
}
