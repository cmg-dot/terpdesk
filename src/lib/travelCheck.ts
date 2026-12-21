import { MAX_TRAVEL_WINDOWS, legWindow, readTravelWindows } from "@/lib/travelWindows";
import type { TravelWindow, WallClockLeg } from "@/lib/travelWindows";
import { wallClockToUtc } from "@/utils/timezone";

/**
 * A travel leg on the state's hours report whose AM/PM cannot be right ("5:00 PM to 6:10 AM": over 12 hours once read as overnight).
 * It used to be dropped without a word, so the travel went unpaid. Now it is kept, staff-only, on the request as
 * `data.travelChecks[timesheetId]`, with the times as written and the likely correction (one AM/PM swapped). Hours review shows
 * "Check travel times"; nothing becomes travel until staff confirm it (app/actions/travelCheck.ts). Never auto-corrected. Pure.
 */

export interface TravelCheck {
  /** The leg's day (yyyy-MM-dd), the service day unless the report dates the leg. */
  date: string;
  /** As written on the report, 24-hour "HH:mm". */
  writtenStart: string;
  writtenEnd: string;
  /** The likely correction, same day, for staff to confirm; null when no AM/PM swap reads as a short trip. */
  suggestion: { start: string; end: string } | null;
}

/** A suggestion longer than this is not a likely trip. */
export const MAX_SUGGESTED_LEG_MINUTES = 4 * 60;
/** A suggested leg that starts before 5 AM or ends after 10 PM is a night-time guess: only taken when nothing better fits. */
const DAY_START = 5 * 60;
const DAY_END = 22 * 60;

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;
const minutesOf = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
const flip = (clock: string): string => `${String((Number(clock.slice(0, 2)) + 12) % 24).padStart(2, "0")}${clock.slice(2)}`;

export interface ServiceSpan {
  start: Date;
  end: Date;
}

interface Candidate {
  start: string;
  end: string;
  flips: number;
  order: number;
}

/** Minutes between a candidate (same day, in the zone) and the service; null when it overlaps the service. */
function gapToService(date: string, c: Candidate, zone: string, service: ServiceSpan): number | null {
  const start = Date.parse(wallClockToUtc(`${date}T${c.start}:00`, zone));
  const end = Date.parse(wallClockToUtc(`${date}T${c.end}:00`, zone));
  if (end <= service.start.getTime()) return (service.start.getTime() - end) / 60000;
  if (start >= service.end.getTime()) return (start - service.end.getTime()) / 60000;
  return null;
}

/**
 * The likely correction: swap the end's AM/PM, the start's, or both, and keep what reads as a trip of up to 4 hours on the same day.
 * With the service's times, a leg must not overlap the service and the one closest to it wins (out before it, back after it); then a
 * daytime trip beats a night-time one, one swap beats two, and the end's swap beats the start's.
 */
function suggest(date: string, leg: WallClockLeg, zone: string, service: ServiceSpan | null): TravelCheck["suggestion"] {
  const all: Candidate[] = [
    { start: leg.startTime, end: flip(leg.endTime), flips: 1, order: 0 },
    { start: flip(leg.startTime), end: leg.endTime, flips: 1, order: 1 },
    { start: flip(leg.startTime), end: flip(leg.endTime), flips: 2, order: 2 },
  ];
  const ranked = all
    .map((c) => {
      const minutes = minutesOf(c.end) - minutesOf(c.start);
      if (minutes <= 0 || minutes > MAX_SUGGESTED_LEG_MINUTES) return null;
      const gap = service ? gapToService(date, c, zone, service) : 0;
      if (gap === null) return null;
      const night = minutesOf(c.start) < DAY_START || minutesOf(c.end) > DAY_END ? 1 : 0;
      return { c, key: [gap, night, c.flips, c.order] };
    })
    .filter((x): x is { c: Candidate; key: number[] } => x !== null)
    .sort((a, b) => a.key.reduce((d, v, i) => d || v - b.key[i], 0));
  return ranked[0] ? { start: ranked[0].c.start, end: ranked[0].c.end } : null;
}

/**
 * The report's legs as travel windows, and the impossible ones as checks. A leg with an unreadable time stays out of both (the parser
 * only passes legs with both times). `service` is the actual service window, else the booking's; it picks the likely correction.
 */
export function readTravelLegs(legs: readonly WallClockLeg[], defaultDate: string, zone: string, service: ServiceSpan | null): { windows: TravelWindow[]; checks: TravelCheck[] } {
  const windows: TravelWindow[] = [];
  const checks: TravelCheck[] = [];
  for (const leg of legs.slice(0, MAX_TRAVEL_WINDOWS)) {
    if (!CLOCK.test(leg.startTime) || !CLOCK.test(leg.endTime)) continue;
    const window = legWindow(leg, defaultDate, zone);
    if (window) {
      windows.push(window);
      continue;
    }
    const date = leg.startDate ?? defaultDate;
    let suggestion: TravelCheck["suggestion"] = null;
    try {
      suggestion = suggest(date, leg, zone, service);
    } catch {
      suggestion = null; // an unreadable date
    }
    checks.push({ date, writtenStart: leg.startTime, writtenEnd: leg.endTime, suggestion });
  }
  return { windows, checks };
}

/** Staff's confirmed times for a check as a travel window on its day (overnight allowed, up to 12 hours), or null when they read wrong. */
export function windowForCheck(date: string, start: string, end: string, zone: string): TravelWindow | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !CLOCK.test(start) || !CLOCK.test(end)) return null;
  return legWindow({ startDate: date, startTime: start, endDate: null, endTime: end }, date, zone);
}

const isClock = (value: unknown): value is string => typeof value === "string" && CLOCK.test(value);

export function isTravelCheck(value: unknown): value is TravelCheck {
  const c = value as Partial<TravelCheck> | null;
  if (!c || typeof c !== "object" || typeof c.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(c.date)) return false;
  if (!isClock(c.writtenStart) || !isClock(c.writtenEnd)) return false;
  return c.suggestion === null || (typeof c.suggestion === "object" && isClock(c.suggestion?.start) && isClock(c.suggestion?.end));
}

/** The checks still open for one timesheet (staff-only request data); empty when none. */
export function readTravelChecks(requestData: unknown, timesheetId: string | null | undefined): TravelCheck[] {
  if (!timesheetId || !requestData || typeof requestData !== "object") return [];
  const map = (requestData as { travelChecks?: unknown }).travelChecks;
  if (!map || typeof map !== "object" || Array.isArray(map)) return [];
  const list = (map as Record<string, unknown>)[timesheetId];
  return Array.isArray(list) ? list.filter(isTravelCheck).slice(0, MAX_TRAVEL_WINDOWS) : [];
}

export type TravelCheckDecision = { action: "save"; start: string; end: string } | { action: "dismiss" };

export type TravelCheckPlan =
  | { ok: true; windows: TravelWindow[]; checks: TravelCheck[]; added: TravelWindow | null }
  | { ok: false; error: string };

export const CHECK_GONE_MESSAGE = "This travel check was already handled. Reload the page.";
export const BAD_TIMES_MESSAGE = "Those travel times do not work: enter a start and an end, under 12 hours apart.";

/**
 * What staff deciding one check changes for its timesheet: "save" adds the confirmed leg to the travel (in time order); "dismiss"
 * leaves it out. Either way the check closes. Pure: the caller writes the result under a row lock.
 */
export function planTravelCheck(requestData: unknown, timesheetId: string, index: number, decision: TravelCheckDecision, zone: string): TravelCheckPlan {
  const checks = readTravelChecks(requestData, timesheetId);
  const check = checks[index];
  if (!check) return { ok: false, error: CHECK_GONE_MESSAGE };
  const windows = readTravelWindows(requestData, timesheetId) ?? [];
  const rest = checks.filter((_, i) => i !== index);
  if (decision.action === "dismiss") return { ok: true, windows, checks: rest, added: null };
  const added = windowForCheck(check.date, decision.start, decision.end, zone);
  if (!added) return { ok: false, error: BAD_TIMES_MESSAGE };
  if (windows.length >= MAX_TRAVEL_WINDOWS) return { ok: false, error: "This record already has the most travel legs it can hold." };
  const next = [...windows, added].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  return { ok: true, windows: next, checks: rest, added };
}

/** "17:00" -> "5:00 PM": a check's times as the report writes them. */
export function clockText(clock: string): string {
  const hours = Number(clock.slice(0, 2));
  return `${hours % 12 === 0 ? 12 : hours % 12}:${clock.slice(3, 5)} ${hours < 12 ? "AM" : "PM"}`;
}
