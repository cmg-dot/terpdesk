import { formatInTimeZone } from "date-fns-tz";
import { sanitizeOrganization } from "@/lib/emailOrganization";
import { hasStreetPlace } from "@/lib/jobPlace";
import { placeName } from "@/lib/jobPlaceLines";
import { getIanaZone } from "@/utils/timezone";

/**
 * The plain text "Copy job details" puts on the clipboard (owner, Phase 41b; Paula's feedback 2026-12-17): the state's SRN and a clean
 * organization name, then the logistics needed to get there, then the team. It leaves terpDESK (texts, other calendars), so it never
 * carries the client's name, DOB, MRN, notes, the APT reference, the title (free text that can hold a name) or the meeting passcode,
 * and a team line names only the other interpreters. Never used in an email (security.md). Pure.
 */

export interface CopyTeam {
  /** The job's interpreter positions, this interpreter's included. */
  positions: number;
  /** The other interpreters booked on it. */
  names: string[];
}

export interface CopyableJob {
  /** The state's SRN, as stored (no "#"). */
  srn?: string | null;
  /** A state job's billing organization, already cleaned (lib/emailOrganization.ts billingOrganizationOf). */
  billingOrganization?: string | null;
  /** The requester's organization as written: shown only when sanitizeOrganization passes it. */
  organization?: string | null;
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
  /** Null or missing: not known (yet), so no Team line. */
  team?: CopyTeam | null;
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
/** `phrase` as whole words, whatever is around it. */
const wholeWords = (phrase: string, flags = "i"): RegExp => new RegExp(`(?<!\\w)${phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\w)`, flags);

/**
 * The state form puts the city in its street box too, so a place named "Lacey" comes with "Lacey Lacey, Washington": the leading copy
 * of the place's own name goes. Only the place's name is collapsed, so a real doubled city ("Walla Walla") is left alone.
 */
function tidyAddress(address: string, venue: string): string {
  if (!venue) return address;
  const doubled = wholeWords(venue).source;
  return address.replace(new RegExp(`^${doubled}\\s+(?=${doubled})`, "i"), "");
}

/** The place and its address, each on its own line. A virtual job has neither unless it has somewhere real to go (a street, a room). */
function whereLines(job: CopyableJob): [string, string][] {
  if (job.isVirtual && !hasStreetPlace(job.onsite)) return [];
  const name = placeName(job.onsite);
  const address = tidyAddress(clean(job.onsite?.address), clean(job.onsite?.venue));
  const location = clean(job.location);
  const fallback = !name && !address && !job.isVirtual && !NOT_A_PLACE.test(location) ? location : "";
  // A place whose name the address already says ("Lacey" over "Lacey, Washington") is not repeated.
  const repeated = Boolean(name && address && wholeWords(name).test(address));
  return [["Place", repeated ? "" : name], ["Address", address || fallback]];
}

function teamLine(team: CopyTeam | null | undefined): string {
  if (!team || team.positions < 2) return "";
  const open = Math.max(0, team.positions - 1 - team.names.length);
  if (team.names.length === 0) return `${team.positions} interpreters, ${open > 1 ? "teammates" : "teammate"} to be confirmed`;
  return open > 0 ? `${team.names.join(", ")}, ${open} more to be confirmed` : team.names.join(", ");
}

export function jobCopyText(job: CopyableJob): string {
  const zone = getIanaZone(job.timeZone ?? undefined);
  const start = instant(job.startsAt);
  const end = instant(job.endsAt);
  const contact = clean(job.onsite?.contact);
  const method = clean(job.onsite?.contactMethod);
  const lines: [string, string][] = [
    ["SRN", clean(job.srn)],
    ["Organization", clean(job.billingOrganization) || sanitizeOrganization(job.organization) || ""],
    ["Date", start ? formatInTimeZone(start, zone, "EEE, MMM d, yyyy") : "Date to be confirmed"],
    ["Time", start ? `${formatInTimeZone(start, zone, "h:mm a")} - ${formatInTimeZone(end ?? start, zone, "h:mm a zzz")}` : ""],
    ["Format", clean(job.format) || (job.isVirtual ? "Virtual" : "In person")],
    ["Setting", clean(job.setting)],
    ["Platform", job.isVirtual ? clean(job.platform) : ""],
    ["Meeting link", job.isVirtual ? clean(job.meetingLink) : ""],
    ["Meeting ID", job.isVirtual ? clean(job.meetingId) : ""],
    ...whereLines(job),
    ["On-site contact", contact ? `${contact}${method ? ` · ${method}` : ""}` : ""],
    ["Team", teamLine(job.team)],
  ];
  return lines.filter(([, value]) => value).map(([label, value]) => `${label}: ${noEmDash(value)}`).join("\n");
}
