import { formatInTimeZone } from "date-fns-tz";
import type { LineView } from "@/lib/invoicing/types";

/** How an invoice line is written, on the page and in the PDF alike. Pure. */

/** "2026-12-11" as "12/11/2026". */
export const usDate = (day: string): string => `${day.slice(5, 7)}/${day.slice(8, 10)}/${day.slice(0, 4)}`;

/** The day the job started, in the zone it was done in, as "12/10/2026". */
export const lineDate = (line: Pick<LineView, "startsAt" | "timeZone">): string => usDate(formatInTimeZone(new Date(line.startsAt), line.timeZone, "yyyy-MM-dd"));

/** "9:00 AM - 10:30 AM" in the job's own zone; an end on another day carries its date ("11:00 PM - 12/10 1:00 AM"). */
export function timeRange(line: Pick<LineView, "startsAt" | "endsAt" | "timeZone">): string {
  const start = new Date(line.startsAt);
  const end = new Date(line.endsAt);
  const sameDay = formatInTimeZone(start, line.timeZone, "yyyy-MM-dd") === formatInTimeZone(end, line.timeZone, "yyyy-MM-dd");
  const first = formatInTimeZone(start, line.timeZone, "h:mm a");
  return sameDay ? `${first} - ${formatInTimeZone(end, line.timeZone, "h:mm a")}` : `${first} - ${formatInTimeZone(end, line.timeZone, "MM/dd h:mm a")}`;
}

export const hoursText = (billedMinutes: number): string => (billedMinutes / 60).toFixed(2);
export const milesText = (tenths: number): string => (tenths > 0 ? (tenths / 10).toFixed(1) : "");
