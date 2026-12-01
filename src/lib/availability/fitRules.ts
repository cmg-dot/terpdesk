import { formatInTimeZone } from "date-fns-tz";
import type { InterpreterFitStatus } from "@/lib/interpreterFit";
import { resolveRequestTimes } from "@/utils/timezone";

/**
 * The availability rules themselves, on rows already read. Shared by the one-person check (conflict.ts, actions/interpreterFit.ts) and
 * the whole-roster check (batchFit.ts), so the two cannot disagree. Pure.
 */

export interface BookingRow {
  requestId: string;
  reqStatus: unknown;
  reqData: unknown;
  reqCreatedAt: Date | string | null;
}

/** A cancelled job is never in anyone's way. */
export function isCancelledStatus(status: unknown): boolean {
  const text = String(status || "").toLowerCase();
  return text === "cancelled" || text === "canceled";
}

/** Whether an accepted booking is in the way of the window. The job being staffed and cancelled jobs never are. */
export function bookingOverlaps(row: BookingRow, startsAt: Date, endsAt: Date, excludeRequestId?: string): boolean {
  if (excludeRequestId && row.requestId === excludeRequestId) return false;
  if (isCancelledStatus(row.reqStatus)) return false;
  const existing = resolveRequestTimes({ createdAt: row.reqCreatedAt, data: row.reqData });
  return new Date(existing.startsAt) < endsAt && new Date(existing.endsAt) > startsAt;
}

/** A job's window as the interpreter's own clock and calendar see it. */
export interface LocalWindow {
  date: string;
  weekday: number;
  startMinute: number;
  /** Counted from the start day's midnight, so a job running past midnight ends after 1440. */
  endMinute: number;
}

export function localWindow(startsAt: Date, endsAt: Date, zone: string): LocalWindow {
  // The weekday comes from the interpreter-local calendar date. Parsing that date at UTC noon makes this a pure Gregorian-date
  // calculation, independent of the server or browser timezone.
  const date = formatInTimeZone(startsAt, zone, "yyyy-MM-dd");
  const weekday = new Date(`${date}T12:00:00.000Z`).getUTCDay();
  const minuteOfDay = (instant: Date) => parseInt(formatInTimeZone(instant, zone, "H"), 10) * 60 + parseInt(formatInTimeZone(instant, zone, "m"), 10);
  const startMinute = minuteOfDay(startsAt);
  let endMinute = minuteOfDay(endsAt);
  const endDate = formatInTimeZone(endsAt, zone, "yyyy-MM-dd");
  if (endDate !== date) {
    const dayDiff = Math.max(1, Math.round((new Date(`${endDate}T00:00:00Z`).getTime() - new Date(`${date}T00:00:00Z`).getTime()) / 86400000));
    endMinute += dayDiff * 1440;
  }
  return { date, weekday, startMinute, endMinute };
}

/** A dated exception decides the day on its own: closed, open all day, or open for a window that must cover the job. */
export function fitFromException(exception: { available: boolean; startMinute: number | null; endMinute: number | null }, window: LocalWindow): InterpreterFitStatus {
  if (!exception.available) return "outside_hours";
  if (exception.startMinute != null && exception.endMinute != null) {
    return exception.startMinute <= window.startMinute && window.endMinute <= exception.endMinute ? "available" : "outside_hours";
  }
  return "available";
}

/** The weekly hours for that weekday: none given, or one of them must cover the whole job. */
export function fitFromRules(rules: readonly { startMinute: number; endMinute: number }[], window: LocalWindow): InterpreterFitStatus {
  if (rules.length === 0) return "not_provided";
  return rules.some((r) => r.startMinute <= window.startMinute && window.endMinute <= r.endMinute) ? "available" : "outside_hours";
}
