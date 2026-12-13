import { and, eq, gt, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { requests, timesheets } from '@/db/schema';
import { getIanaZone, resolveRequestTimes, utcToWallClock } from '@/utils/timezone';
import { hashToken, TOKEN_PATTERN } from '@/lib/timesheetToken';
import { ODHH_VERIFICATION_FORM_URL } from '@/lib/odhhPortal';
import { isStateJobRequest } from '@/lib/stateJob';
import { isTravelTimeEligible } from '@/lib/travelEligibility';
import { isOnsiteSignatureRequired } from '@/lib/onsiteSignature';

export interface TimesheetAppointment {
  timesheetId: string;
  requestId: string;
  /** Whose timesheet it is (the page's portal button checks they have a login). */
  interpreterId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  ianaZone: string;
  /** Scheduled start/end as wall-clock strings in the appointment zone (yyyy-MM-ddTHH:mm). */
  defaultStart: string;
  defaultEnd: string;
  format: string;
  location: string | null;
  isOdhh: boolean;
  /** Travel start and end are asked and accepted only on an ODHH in-person or hybrid job (lib/travelEligibility.ts). */
  travelEligible: boolean;
  /** Link-out to the state ODHH portal; only set for ODHH assignments. */
  odhhPortalUrl: string | null;
  /** The job needs the on-site contact's printed name and signature next to the interpreter's (decided from the job, see onsiteSignature.ts). */
  onsiteSignatureRequired: boolean;
}

interface LooseDetails {
  timeZone?: string;
  timezone?: string;
  format?: string;
  location?: string;
  address?: string;
}

const asText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/**
 * Resolves a raw magic-link token to its appointment. Returns null when the token is
 * malformed, unknown, expired, or the timesheet is no longer 'pending'.
 */
export async function getPendingTimesheetByToken(token: string): Promise<TimesheetAppointment | null> {
  if (!TOKEN_PATTERN.test(token)) return null;

  const [row] = await db
    .select({
      timesheetId: timesheets.id,
      requestId: requests.id,
      interpreterId: timesheets.interpreterId,
      title: requests.title,
      createdAt: requests.createdAt,
      data: requests.data,
      isStateJob: requests.isStateJob,
    })
    .from(timesheets)
    .innerJoin(requests, eq(timesheets.requestId, requests.id))
    .where(
      and(
        eq(timesheets.tokenHash, hashToken(token)),
        eq(timesheets.status, 'pending'),
        gt(timesheets.tokenExpiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!row) return null;
  if (isStateJobRequest(row)) return null;

  const { startsAt, endsAt } = resolveRequestTimes({ createdAt: row.createdAt, data: row.data });
  const data = row.data as unknown as { details?: LooseDetails; intake?: { program?: string; odhhSrn?: string } } & LooseDetails;
  const details: LooseDetails = data.details ?? {};
  const isOdhh = data.intake?.program === "WA ODHH" || data.intake?.program === "wa_odhh";
  const ianaZone = getIanaZone(details.timeZone ?? details.timezone ?? data.timeZone ?? data.timezone);

  return {
    timesheetId: row.timesheetId,
    requestId: row.requestId,
    interpreterId: row.interpreterId,
    title: row.title,
    startsAt,
    endsAt,
    ianaZone,
    defaultStart: utcToWallClock(startsAt, ianaZone),
    defaultEnd: utcToWallClock(endsAt, ianaZone),
    format: asText(details.format) ?? asText(data.format) ?? 'In person',
    location: asText(details.location) ?? asText(details.address) ?? asText(data.location),
    isOdhh,
    travelEligible: isTravelTimeEligible(row),
    odhhPortalUrl: isOdhh ? ODHH_VERIFICATION_FORM_URL : null,
    onsiteSignatureRequired: isOnsiteSignatureRequired(row),
  };
}

/** How long after submitting the same link still shows the success page; afterwards it shows the generic fallback. */
const SUCCESS_WINDOW_MS = 15 * 60_000;

/**
 * A link whose timesheet was submitted moments ago (so the page re-render right after submitting, or a quick reload,
 * shows the success screen). Returns null for anything else, including the same link opened later.
 */
export async function getRecentTimesheetSubmission(token: string): Promise<{ title: string; submittedAt: string; interpreterId: string } | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const since = new Date(Date.now() - SUCCESS_WINDOW_MS);
  const [row] = await db
    .select({ title: requests.title, submittedAt: timesheets.submittedAt, interpreterId: timesheets.interpreterId })
    .from(timesheets)
    .innerJoin(requests, eq(timesheets.requestId, requests.id))
    .where(and(eq(timesheets.tokenHash, hashToken(token)), inArray(timesheets.status, ['submitted', 'approved']), gt(timesheets.submittedAt, since)))
    .limit(1);
  return row?.submittedAt ? { title: row.title, submittedAt: row.submittedAt.toISOString(), interpreterId: row.interpreterId } : null;
}
