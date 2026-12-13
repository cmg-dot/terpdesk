import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

/**
 * The confidentiality agreement's rules (Phase 41, Batch 3). Two periods a year in the agency's own zone: "YYYY-H1" runs Jan 1 to Jun 30 and
 * "YYYY-H2" Jul 1 to Dec 31. A published text applies from its effective period (the first text at once; later ones at the next period,
 * unless published "immediate"). An interpreter is Signed when they signed the text in force this period, else Due, and Overdue once the
 * 14-day grace has passed since the latest of: the period start, their joining the roster, and the text's publish time. Status only: it
 * never blocks an offer or a booking. Pure.
 */

export type PeriodKey = string;
export type FormEffect = "next_cycle" | "immediate";
export type ConfidentialityStatus = "signed" | "due" | "overdue";

export const CONFIDENTIALITY_ZONE = "America/Los_Angeles";
export const GRACE_DAYS = 14;
const DAY_MS = 86_400_000;

export function periodKeyFor(at: Date): PeriodKey {
  const [year, month] = formatInTimeZone(at, CONFIDENTIALITY_ZONE, "yyyy-M").split("-").map(Number);
  return `${year}-H${month <= 6 ? 1 : 2}`;
}

const parse = (key: PeriodKey): { year: number; half: 1 | 2 } => ({ year: Number(key.slice(0, 4)), half: key.endsWith("H1") ? 1 : 2 });

/** The instant the period starts: midnight on Jan 1 or Jul 1, agency time. */
export function periodStart(key: PeriodKey): Date {
  const { year, half } = parse(key);
  return fromZonedTime(`${year}-${half === 1 ? "01" : "07"}-01T00:00:00`, CONFIDENTIALITY_ZONE);
}

export function nextPeriod(key: PeriodKey): PeriodKey {
  const { year, half } = parse(key);
  return half === 1 ? `${year}-H2` : `${year + 1}-H1`;
}

/** "January to June 2027", "July to December 2027". */
export function periodLabel(key: PeriodKey): string {
  const { year, half } = parse(key);
  return `${half === 1 ? "January to June" : "July to December"} ${year}`;
}

/** The period a text published now applies from: the first text, or an immediate one, at once; any other at the next period. */
export function effectivePeriodFor(effect: FormEffect, publishedAt: Date, hasEarlier: boolean): PeriodKey {
  const now = periodKeyFor(publishedAt);
  return effect === "immediate" || !hasEarlier ? now : nextPeriod(now);
}

export interface VersionFacts {
  id: string;
  effectivePeriod: PeriodKey;
  publishedAt: Date;
}

/** The newest text whose effective period has begun by `key` (keys compare as text: "2027-H1" < "2027-H2" < "2028-H1"). */
export function versionInForce<T extends VersionFacts>(versions: readonly T[], key: PeriodKey): T | null {
  let best: T | null = null;
  for (const v of versions) {
    if (v.effectivePeriod > key) continue;
    if (!best || v.publishedAt.getTime() > best.publishedAt.getTime()) best = v;
  }
  return best;
}

export function statusFor(p: {
  now: Date;
  version: VersionFacts | null;
  signatures: readonly { formVersionId: string; periodKey: PeriodKey }[];
  rosterSince: Date;
}): ConfidentialityStatus | null {
  if (!p.version) return null;
  const key = periodKeyFor(p.now);
  if (p.signatures.some((s) => s.periodKey === key && s.formVersionId === p.version?.id)) return "signed";
  const graceFrom = Math.max(periodStart(key).getTime(), p.rosterSince.getTime(), p.version.publishedAt.getTime());
  return p.now.getTime() > graceFrom + GRACE_DAYS * DAY_MS ? "overdue" : "due";
}

/** The exact text a signature covers: the title, a blank line, the body; line endings as \n. */
export const agreementText = (title: string, body: string): string => `${title}\n\n${body}`.replace(/\r\n?/g, "\n");
