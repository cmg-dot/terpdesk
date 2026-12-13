import { formatInTimeZone } from "date-fns-tz";
import type { CalendarView } from "@/lib/calendarNav";
import { parseDateKey } from "@/lib/dateTimePicker";
import { getIanaZone } from "@/utils/timezone";

/**
 * Where the interpreter's calendar is, kept in its address (/interpreter-calendar?date=yyyy-MM-dd&view=month), so opening a job and
 * coming back lands on the same month. Pure.
 */

export const INTERPRETER_CALENDAR_PATH = "/interpreter-calendar";
const VIEWS: readonly CalendarView[] = ["month", "week", "day"];

/** The day and view the address names; each is null when missing or not valid. */
export function readCalendarAddress(get: (name: string) => string | null): { dateKey: string | null; view: CalendarView | null } {
  const date = get("date") ?? "";
  const view = get("view") ?? "";
  return {
    dateKey: parseDateKey(date) ? date : null,
    view: (VIEWS as readonly string[]).includes(view) ? (view as CalendarView) : null,
  };
}

export const calendarAddress = (dateKey: string, view: CalendarView): string =>
  `${INTERPRETER_CALENDAR_PATH}?${new URLSearchParams({ date: dateKey, view }).toString()}`;

/** "View in calendar" from a job: the job's own day in its zone, or the calendar itself when the start can't be read. */
export function jobCalendarHref(startsAt: string | null | undefined, zone: string | null | undefined): string {
  const start = startsAt ? new Date(startsAt) : null;
  if (!start || Number.isNaN(start.getTime())) return INTERPRETER_CALENDAR_PATH;
  return `${INTERPRETER_CALENDAR_PATH}?date=${formatInTimeZone(start, getIanaZone(zone ?? undefined), "yyyy-MM-dd")}`;
}
