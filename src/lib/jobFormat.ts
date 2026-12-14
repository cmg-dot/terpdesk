import { hasStreetPlace } from "@/lib/jobPlace";

/**
 * Whether a job is in person, virtual or hybrid: ONE rule for the emails (summarizeJob), the interpreter's job screen (interpreterJobView)
 * and the staff screens and edit form (mapRequestRow), so an email can never say "In person" while the app says Virtual.
 *  - The saved format, else the state form's format code, else the isVirtual flag, else the venue ("Virtual" or no venue reads Virtual).
 *  - A meeting link means the job is online whatever the format says: Virtual, or Hybrid when it also has a physical place.
 * `display` is the app's wording (the saved label where it has one); `emailLabel` is one of three fixed labels, so free text never
 * reaches an email. Pure.
 */

export type JobFormatKind = "in_person" | "virtual" | "hybrid";

export const EMAIL_FORMAT_LABELS: Record<JobFormatKind, string> = {
  in_person: "In person",
  virtual: "Virtual",
  hybrid: "Hybrid (in person and virtual)",
};

/** The labels the request forms save (lib/publicIntake.ts FORMATS, the edit page's options). */
const SAVED_LABELS: Record<JobFormatKind, string> = { in_person: "In person", virtual: "Virtual", hybrid: "Hybrid — in person and virtual" };

export interface JobFormat {
  kind: JobFormatKind;
  /** Online at all (virtual or hybrid with a link): the meeting details apply. */
  isVirtual: boolean;
  display: string;
  emailLabel: string;
}

type Loose = Record<string, unknown>;
const asLoose = (value: unknown): Loose => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : {});
const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export function resolveJobFormat(requestData: unknown): JobFormat {
  const data = asLoose(requestData);
  const details = asLoose(data.details);
  const onsite = asLoose(data.onsite);
  const link = [details.meetingLink, details.virtualLink, data.meetingLink, data.virtualLink].some((value) => text(value) !== "");
  const code = text(details.formatCode).toLowerCase() as JobFormatKind;
  const venue = text(onsite.venue);
  // A street address, building, floor, room, entrance or parking note; a city and ZIP alone (the host's city on a virtual form) is not.
  const place = hasStreetPlace(onsite);
  const stated =
    text(details.format) ||
    text(data.format) ||
    (SAVED_LABELS[code] ?? "") ||
    (typeof data.isVirtual === "boolean" ? (data.isVirtual ? "Virtual" : "In person") : "") ||
    // A named place, or an address, building or room, is somewhere to go; nothing at all (or "Virtual") reads Virtual.
    ((venue && !venue.toLowerCase().includes("virtual")) || place ? "In person" : "Virtual");
  const lower = stated.toLowerCase();
  const saysVirtual = lower.includes("virtual");
  const kind: JobFormatKind = lower.includes("hybrid") ? "hybrid" : saysVirtual ? "virtual" : link ? (place ? "hybrid" : "virtual") : "in_person";
  return {
    kind,
    isVirtual: saysVirtual || link,
    // The app shows the saved words unless a link overrides an in-person label.
    display: saysVirtual || !link ? stated : SAVED_LABELS[kind],
    emailLabel: EMAIL_FORMAT_LABELS[kind],
  };
}
