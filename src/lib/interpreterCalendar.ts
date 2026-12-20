import { formatInTimeZone } from "date-fns-tz";
import { isAppointmentHappeningNow } from "@/utils/happeningNow";

/**
 * What the interpreter's calendar draws, and the text on it (moved out of the calendar page unchanged). Pure.
 */

export interface CalendarAppointment {
  id: string;
  requestId?: string;
  start: Date;
  end: Date;
  startsAt: string;
  endsAt: string;
  title: string;
  agencyName: string;
  timeZone?: string;
  status?: string;
  /** A booking the agency cancelled with a billable outcome: drawn gray, labelled, never live, and still opens the job. */
  cancelledBillable?: true;
  raw?: unknown;
}

/** The label on a billable cancelled booking in every calendar view. */
export const CANCELLED_BILLABLE_LABEL = "Cancelled · billable";

export interface CalendarBusyBlock {
  id: string;
  label: string;
  timeZone: string;
  isAllDay: boolean;
  start: string;
  end: string;
}

/** A personal job as `td_availability_view` returns it (the interpreter's own, so the label is theirs to see). */
export interface PersonalJobForCalendar {
  id: string;
  label: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
}

/** Personal jobs as read-only blocks for the calendar (drawn apart from private busy time): the label, else "Personal job". */
export const personalJobBlocks = (jobs: readonly PersonalJobForCalendar[]): CalendarBusyBlock[] =>
  jobs.map((j) => ({ id: j.id, label: j.label || "Personal job", timeZone: j.timeZone, isAllDay: false, start: j.startsAt, end: j.endsAt }));

/** A job as the interpreter's job list (or the copy this browser keeps) describes it. Every field may be missing. */
export interface CalendarJobSource {
  id: string | number;
  requestId?: string;
  status?: string;
  title?: string;
  startsAt?: string;
  endsAt?: string;
  agencyName?: string;
  location?: string;
  timeZone?: string;
  details?: { startDate?: string; startTime?: string; endDate?: string; endTime?: string; timeZone?: string } | null;
  /** Billing's verdict on a cancelled booking (getInterpreterOffers); null on a voided or returned job. */
  cancellation?: { billable?: boolean } | null;
}

const isBillableCancelled = (j: CalendarJobSource): boolean => String(j.status || "").toLowerCase() === "cancelled" && j.cancellation?.billable === true;

/** An ISO time for a loose date value (a date, a "2026-12-01 09:00" string, a timestamp), or null when it is not a date. */
export const parseSafeIso = (dateVal: string | number | Date | null | undefined): string | null => {
  if (!dateVal) return null;
  let d = new Date(dateVal);
  if (!isNaN(d.getTime())) return d.toISOString();
  if (typeof dateVal === "string") {
    d = new Date(dateVal.replace(" ", "T"));
    if (!isNaN(d.getTime())) return d.toISOString();
  }
  return null;
};

/**
 * The jobs the interpreter has booked, as calendar entries, plus bookings cancelled with a billable outcome (marked, so they can be
 * billed from the job page; Option B, 2026-12-20). A cancellation that is not billable leaves the calendar. Test jobs ("fictional") are
 * left out. The subscribed calendar feed (lib/calendarFeed) keeps booked jobs only.
 */
export function bookedAppointments(sourceList: readonly CalendarJobSource[]): CalendarAppointment[] {
  return sourceList
    .filter((j) => {
      const status = String(j.status || "").toLowerCase();
      return (status === "booked" || status === "accepted" || isBillableCancelled(j)) && !String(j.id).includes("fictional") && !(j.title || "").includes("Fictional");
    })
    .map((j) => {
      const startsAt = j.startsAt || parseSafeIso(j.details?.startDate ? `${j.details.startDate}T${j.details.startTime || "00:00"}` : null) || new Date().toISOString();
      let endsAt = j.endsAt || parseSafeIso(j.details?.endDate ? `${j.details.endDate}T${j.details.endTime || "00:00"}` : null);
      if (!endsAt) {
        endsAt = new Date(new Date(startsAt).getTime() + 3600000).toISOString();
      }
      return {
        id: String(j.id),
        requestId: j.requestId || String(j.id),
        start: new Date(startsAt),
        end: new Date(endsAt),
        startsAt,
        endsAt,
        title: j.title || "Interpreting request",
        agencyName: j.agencyName || j.location || "QA Fixture Agency",
        timeZone: j.timeZone || j.details?.timeZone,
        status: j.status,
        ...(isBillableCancelled(j) ? { cancelledBillable: true as const } : {}),
        raw: j,
      };
    });
}

/** "9:00 AM – 10:00 AM PST" in the zone the calendar is showing. */
export const formatEventTimes = (zone: string, startsAt: string | Date, endsAt: string | Date): string => {
  const s = new Date(startsAt);
  const e = new Date(endsAt);
  return `${formatInTimeZone(s, zone, "h:mm a")} – ${formatInTimeZone(e, zone, "h:mm a zzz")}`;
};

/** A busy block's times, or "All day · PST" for one that runs from midnight to midnight. */
export const formatBusyBlockTimes = (zone: string, block: CalendarBusyBlock): string => {
  const s = new Date(block.start);
  const e = new Date(block.end);
  const startH = parseInt(formatInTimeZone(s, zone, "H"), 10);
  const startM = parseInt(formatInTimeZone(s, zone, "m"), 10);
  const endH = parseInt(formatInTimeZone(e, zone, "H"), 10);
  const endM = parseInt(formatInTimeZone(e, zone, "m"), 10);
  const isAllDay = block.isAllDay || (startH === 0 && startM === 0 && endH === 0 && endM === 0);
  const tzAbbr = formatInTimeZone(s, zone, "zzz");
  if (isAllDay) return `All day · ${tzAbbr}`;
  return `${formatInTimeZone(s, zone, "h:mm a")} – ${formatInTimeZone(e, zone, "h:mm a zzz")}`;
};

/** Appointments for the calendar day `dateKey` (yyyy-MM-dd) in `zone`. */
export const appointmentsOnDay = (appointments: readonly CalendarAppointment[], zone: string, dateKey: string): CalendarAppointment[] =>
  appointments.filter((a) => formatInTimeZone(new Date(a.startsAt), zone, "yyyy-MM-dd") === dateKey);

/** Busy blocks that start on the calendar day `dateKey` (yyyy-MM-dd) in `zone`. */
export const busyBlocksOnDay = (blocks: readonly CalendarBusyBlock[], zone: string, dateKey: string): CalendarBusyBlock[] =>
  blocks.filter((b) => formatInTimeZone(new Date(b.start), zone, "yyyy-MM-dd") === dateKey);

/** Whether to draw an entry as "Live now": never a cancelled one. */
export const isLiveOnCalendar = (appointment: CalendarAppointment, nowMs: number): boolean => !appointment.cancelledBillable && isAppointmentHappeningNow(appointment, nowMs);

/** What is happening now first, then by start time. */
export const sortLiveFirst = (appointments: readonly CalendarAppointment[], nowMs: number): CalendarAppointment[] =>
  [...appointments].sort((a, b) => {
    const aHappening = isLiveOnCalendar(a, nowMs);
    const bHappening = isLiveOnCalendar(b, nowMs);
    if (aHappening && !bHappening) return -1;
    if (!aHappening && bHappening) return 1;
    return new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();
  });
