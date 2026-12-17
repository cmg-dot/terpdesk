import type { CalendarView } from "@/lib/calendarNav";
import { parseDateKey } from "@/lib/dateTimePicker";

/**
 * Where the agency calendar was left (Josie, 2026-12-18): picking January, opening a job and coming back keeps January. The address
 * (/calendar?date=yyyy-MM-dd&view=month) keeps it for Back; this tab's session storage keeps it for the sidebar's bare /calendar.
 * "Today" moves the place to today like any other move. Pure.
 */

export const AGENCY_CALENDAR_PATH = "/calendar";
export const AGENCY_CALENDAR_PLACE_KEY = "terpdesk_agency_calendar_place";

export interface CalendarPlace {
  dateKey: string;
  view: CalendarView;
}

const VIEWS: readonly string[] = ["month", "week", "day"];

export const agencyCalendarAddress = (dateKey: string, view: CalendarView): string =>
  `${AGENCY_CALENDAR_PATH}?${new URLSearchParams({ date: dateKey, view }).toString()}`;

export const savedPlaceText = (dateKey: string, view: CalendarView): string => JSON.stringify({ dateKey, view });

/** The place saved in session storage, or null when there is none or it can't be read. */
export function readSavedPlace(text: string | null): CalendarPlace | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const { dateKey, view } = value as { dateKey?: unknown; view?: unknown };
    if (typeof dateKey !== "string" || !parseDateKey(dateKey) || typeof view !== "string" || !VIEWS.includes(view)) return null;
    return { dateKey, view: view as CalendarView };
  } catch {
    return null;
  }
}

/** The saved place to go back to, or null when the address already names a day (it wins) or nothing was saved. */
export function placeToRestore(address: { dateKey: string | null; view: CalendarView | null }, saved: CalendarPlace | null): CalendarPlace | null {
  if (address.dateKey || !saved) return null;
  return { dateKey: saved.dateKey, view: address.view ?? saved.view };
}
