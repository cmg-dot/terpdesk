import { formatInTimeZone } from "date-fns-tz";
import { placeName } from "@/lib/jobPlaceLines";
import { getIanaZone } from "@/utils/timezone";

/**
 * The plain text "Copy job details" puts on the clipboard (owner, Phase 41b): the logistics needed to get there, and nothing that
 * identifies the client. It leaves terpDESK (texts, other calendars), so it never carries the client's name, notes, a reference, the
 * title (free text that can hold a name) or the meeting passcode. Pure.
 */

export interface CopyableJob {
  startsAt?: string | null;
  endsAt?: string | null;
  timeZone?: string | null;
  isVirtual: boolean;
  format?: string;
  setting?: string;
  platform?: string | null;
  meetingLink?: string | null;
  meetingId?: string | null;
  location: string;
  onsite?: Record<string, string>;
}

/** House rule: no em dashes in copy. A value written with one ("Hybrid — in person and virtual") reads with a comma instead. */
const noEmDash = (value: string): string => value.replace(/\s*—\s*/g, ", ");
const clean = (value: unknown): string => (typeof value === "string" ? value.trim() : "");
const instant = (value: string | null | undefined): Date | null => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};
/** Placeholders the app writes into `location` when there is no real place. */
const NOT_A_PLACE = /^(?:virtual\b|location pending$|location shared after you accept$)/i;

function whereLine(job: CopyableJob): string {
  const name = placeName(job.onsite);
  const address = clean(job.onsite?.address);
  const place = [name, address].filter(Boolean).join(", ");
  if (place) return place;
  const location = clean(job.location);
  return job.isVirtual || NOT_A_PLACE.test(location) ? "" : location;
}

export function jobCopyText(job: CopyableJob): string {
  const zone = getIanaZone(job.timeZone ?? undefined);
  const start = instant(job.startsAt);
  const end = instant(job.endsAt);
  const contact = clean(job.onsite?.contact);
  const method = clean(job.onsite?.contactMethod);
  const lines: [string, string][] = [
    ["Date", start ? formatInTimeZone(start, zone, "EEE, MMM d, yyyy") : "Date to be confirmed"],
    ["Time", start ? `${formatInTimeZone(start, zone, "h:mm a")} - ${formatInTimeZone(end ?? start, zone, "h:mm a zzz")}` : ""],
    ["Format", clean(job.format) || (job.isVirtual ? "Virtual" : "In person")],
    ["Setting", clean(job.setting)],
    ["Platform", job.isVirtual ? clean(job.platform) : ""],
    ["Meeting link", job.isVirtual ? clean(job.meetingLink) : ""],
    ["Meeting ID", job.isVirtual ? clean(job.meetingId) : ""],
    ["Address", whereLine(job)],
    ["On-site contact", contact ? `${contact}${method ? ` · ${method}` : ""}` : ""],
  ];
  return lines.filter(([, value]) => value).map(([label, value]) => `${label}: ${noEmDash(value)}`).join("\n");
}
