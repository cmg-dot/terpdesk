import { isOdhhProgram } from "@/lib/stateJob";

/**
 * Whether travel time can be asked for, accepted or logged on a job. ONLY an ODHH job where the interpreter travels (in person or
 * hybrid) allows it: Apple Health, every non-state job and every virtual job do not. This is the one rule behind every interpreter-facing
 * travel prompt (accept dialog, email-link confirm page, hours form, cancellation form) and behind the server checks that back them
 * and the billing warning. Pure; the server computes it once and the browser is only told the answer.
 *
 * - Program: `intake.program` is ODHH. An SRN alone does not count, and none is required (staff-typed jobs often have none yet).
 * - Modality: the job's format label (staff can edit it) first, else the state email parser's `formatCode`. Hybrid counts even with a
 *   meeting link. An "In person" job that also carries a meeting link is treated as online, and a job with no format fails closed.
 */

type Loose = Record<string, unknown>;

const loose = (value: unknown): Loose => (typeof value === "object" && value !== null ? (value as Loose) : {});
const text = (value: unknown): string => (typeof value === "string" ? value.trim().toLowerCase() : "");

type Modality = "in_person" | "hybrid" | "virtual" | "unknown";

function modalityOf(details: Loose, data: Loose): Modality {
  const stated = text(details.format) || text(data.format) || text(details.formatCode);
  if (stated.includes("hybrid")) return "hybrid";
  if (stated.includes("virtual")) return "virtual";
  if (/in[\s_-]?person/.test(stated)) return "in_person";
  return "unknown";
}

export function isTravelTimeEligible(job: { data?: unknown } | null | undefined): boolean {
  const data = loose(job?.data);
  const program = loose(data.intake).program;
  if (!isOdhhProgram(typeof program === "string" ? program.trim() : undefined)) return false;

  const details = loose(data.details);
  const modality = modalityOf(details, data);
  if (modality === "hybrid") return true;
  if (modality !== "in_person") return false;
  const hasLink = [details.meetingLink, details.virtualLink, data.meetingLink, data.virtualLink].some((v) => text(v) !== "");
  return !hasLink;
}

/** An hours submission with its travel window cleared unless the job allows travel time: the server's check behind the forms' hidden fields. */
export function withoutIneligibleTravel<T extends { travelStartTime?: string | null; travelEndTime?: string | null }>(extra: T | undefined, eligible: boolean): T | undefined {
  if (eligible || !extra) return extra;
  return { ...extra, travelStartTime: null, travelEndTime: null };
}
