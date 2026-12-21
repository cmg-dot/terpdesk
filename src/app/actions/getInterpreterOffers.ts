"use server";

import { positionCount, positionOrdinal } from "@/lib/positions";
import { isClientRequested } from "@/lib/clientRequested";
import { isOnsiteSignatureRequired } from "@/lib/onsiteSignature";
import { requireInterpreter } from "@/lib/auth/guards";
import { db } from "@/db";
import { requests, offers, interpreters } from "@/db/schema";
import { eq } from "drizzle-orm";
import { resolveRequestTimes } from "@/utils/timezone";
import { isStateJobRequest } from "@/lib/stateJob";
import { isTravelTimeEligible } from "@/lib/travelEligibility";
import { interpreterJobView } from "@/lib/interpreterJobData";
import { latestSheetsByRequest, resolveOwnHours } from "@/lib/ownHours";
import { DEFAULT_AGENCY_NAME } from "@/lib/agency";
import { loadCancellationRules } from "@/lib/cancellationRules";
import { interpreterCancellationVerdict } from "@/lib/interpreterCancellation";
import { jobHeadline } from "@/lib/jobHeadline";
import { odhhCancellationReport } from "@/lib/odhhCancellationReport";

type Loose = Record<string, unknown>;
const asLoose = (value: unknown): Loose => (value && typeof value === "object" && !Array.isArray(value) ? (value as Loose) : {});
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

// The email argument is ignored: only the signed-in interpreter's own offers are ever returned.
export async function fetchInterpreterOffers(_interpreterEmail?: string) {
  const { interpreterId } = await requireInterpreter();
  const interpreterRows = await db.select().from(interpreters).where(eq(interpreters.id, interpreterId));
  if (!interpreterRows.length) return [];
  const interpreter = interpreterRows[0];

  // Join offers with requests
  const offersData = await db.select({
    offer: offers,
    request: requests,
  })
  .from(offers)
  .innerJoin(requests, eq(offers.requestId, requests.id))
  .where(eq(offers.interpreterId, interpreter.id));

  const now = new Date();

  // Inspect pending offers and auto-expire those whose appointment has passed
  for (const row of offersData) {
    if (row.offer.status === 'pending') {
      const { endsAt } = resolveRequestTimes(row.request);
      const endsAtDate = new Date(endsAt);
      if (!isNaN(endsAtDate.getTime()) && now > endsAtDate) {
        // Expire offer in PostgreSQL offers table
        await db.update(offers)
          .set({ status: 'expired', updatedAt: now })
          .where(eq(offers.id, row.offer.id));
        row.offer.status = 'expired';

        // Sync cached offers inside requests.data if present
        const rowData = asLoose(row.request.data);
        let modifiedData = false;
        if (Array.isArray(rowData.offers)) {
          rowData.offers = rowData.offers.map((o: unknown) => {
            const cached = asLoose(o);
            return cached.id === row.offer.id ? { ...cached, status: 'expired', state: 'expired', expiredAt: now.toISOString() } : o;
          });
          modifiedData = true;
        }

        // Update parent request status if it was awaiting response and has no other pending offers
        const allOffersForReq = await db.select().from(offers).where(eq(offers.requestId, row.request.id));
        const hasOtherLivePending = allOffersForReq.some(o => o.id !== row.offer.id && o.status === 'pending');
        const hasAccepted = allOffersForReq.some(o => o.status === 'accepted');

        if (row.request.status === 'Offer awaiting response' && !hasOtherLivePending) {
          const newReqStatus = hasAccepted ? 'Partially staffed' : 'Unfilled / draft';
          await db.update(requests)
            .set({
              status: newReqStatus,
              data: modifiedData ? (rowData as typeof row.request.data) : row.request.data,
              updatedAt: now
            })
            .where(eq(requests.id, row.request.id));
          row.request.status = newReqStatus;
        } else if (modifiedData) {
          await db.update(requests)
            .set({ data: rowData as typeof row.request.data, updatedAt: now })
            .where(eq(requests.id, row.request.id));
        }
      }
    }
  }

  // Magic-link timesheets this interpreter submitted (also covers ones sent before they were mirrored into the request).
  const sheetByRequest = await latestSheetsByRequest(interpreter.id);

  // A cancelled booking carries billing's verdict (billable or not) so the interpreter sees which it is, whether or not the Billing
  // module is switched on (Option B, 2026-12-20). Only loaded when there is a cancelled booking to judge.
  const hasCancelledBooking = offersData.some((row) => row.offer.status === 'cancelled' || (row.offer.status === 'accepted' && Boolean(row.request.canceledAt)));
  const cancellationRules = hasCancelledBooking ? await loadCancellationRules() : null;

  return offersData.map(row => {
    const rowData = asLoose(row.request.data);
    const details = asLoose(rowData.details);

    const { startsAt, endsAt } = resolveRequestTimes(row.request);

    // Everything the browser gets about the job is built by the allowlist in interpreterJobData.ts. Only a live booking
    // (accepted, and not cancelled below) gets the full place and the meeting credentials.
    const requestCancelled = Boolean(row.request.canceledAt) || /^cancel+ed$/i.test(row.request.status);
    const access = requestCancelled ? 'closed' : row.offer.status === 'accepted' ? 'booked' : row.offer.status === 'pending' ? 'offer' : 'closed';
    const job = interpreterJobView(rowData, access);

    // A cancelled appointment closes its offers (see cancelRequest). This also covers older cancellations that left the
    // offer 'accepted', so a cancelled job is never shown to the interpreter as Booked or Happening now.
    const effectiveOfferStatus =
      requestCancelled && row.offer.status === 'accepted' ? 'cancelled'
      : requestCancelled && row.offer.status === 'pending' ? 'withdrawn'
      : row.offer.status;
    // Only the viewer's OWN hours (see resolveOwnHours), with their magic-link timesheet layered on.
    const sheet = row.offer.status === 'accepted' ? sheetByRequest.get(row.request.id) : undefined;
    const { posIdx, isTeamJob, hoursSub } = resolveOwnHours({ rowData, offerId: row.offer.id, interpreterId: interpreter.id, sheet });

    // Set by a post-booking edit for the offers that were booked at the time (see jobUpdateNotice.ts).
    const update = rowData.detailsUpdate as { at?: unknown; fields?: unknown; offerIds?: unknown } | undefined;
    const detailsUpdated =
      row.offer.status === 'accepted' && Array.isArray(update?.offerIds) && update.offerIds.includes(row.offer.id) && typeof update.at === 'string'
        ? { at: update.at, fields: Array.isArray(update.fields) ? update.fields.filter((f): f is string => typeof f === 'string') : [] }
        : null;

    // Billing's verdict on a cancelled booking: billable or not, and when. None on a voided or returned job.
    const cancellation = cancellationRules && effectiveOfferStatus === 'cancelled' ? interpreterCancellationVerdict(row.request, cancellationRules) : null;
    const isStateJob = isStateJobRequest(row.request);

    return {
      id: row.offer.id,
      requestId: row.request.id,
      positionIndex: posIdx,
      positionOrdinal: positionOrdinal(rowData, posIdx),
      positionCount: positionCount(rowData),
      detailsUpdated,
      // "ODHH 202787460 - Seattle Children's Hospital" on a state job, the same header the agency sees (lib/jobHeadline.ts).
      title: jobHeadline({ srn: job.data.intake.odhhSrn, organization: job.organization, venue: job.onsite.venue, title: row.request.title }),
      startsAt,
      endsAt,
      status: effectiveOfferStatus,
      expiredAt: row.offer.status === 'expired' ? (row.offer.updatedAt ? row.offer.updatedAt.toISOString() : endsAt) : null,
      // The offer's own response deadline: a pending offer past it can no longer be accepted, so the lists hide it.
      offerExpiresAt: row.offer.expiresAt.toISOString(),
      requestStatus: row.request.status,
      // Team jobs: request-wide status/travel describe both positions, so the UI must not use them for this
      // interpreter's hours (see scopedRequestStatus).
      isTeamJob,
      agencyName: DEFAULT_AGENCY_NAME,
      interpreterId: row.offer.interpreterId,
      // The yes / no only, for this offer's own interpreter (never the requested name; lib/clientRequested.ts). Not on a closed job.
      clientRequested: access !== 'closed' && isClientRequested(rowData, row.offer.interpreterId),
      program: textOf(asLoose(rowData.intake).program) || "General",
      isStateJob,
      // Whether the accept dialog and the hours forms may ask about travel time: ODHH in person or hybrid only (lib/travelEligibility.ts).
      travelEligible: isTravelTimeEligible(row.request),
      // Whether the form must collect the on-site contact's sign-off (always false for a state job); the server checks it again on submit.
      onsiteSignatureRequired: isOnsiteSignatureRequired(row.request),
      timeZone: textOf(details.timeZone) || "America/Los_Angeles",
      organization: job.organization,
      billingOrganization: job.billingOrganization,
      hoursSubmission: hoursSub,
      // Request-level columns are a single-position legacy field; never shown on a team job (each position's own
      // values are in hoursSubmission).
      travelStartTime: !isTeamJob && row.request.travelStartTime ? row.request.travelStartTime.toISOString() : null,
      travelEndTime: !isTeamJob && row.request.travelEndTime ? row.request.travelEndTime.toISOString() : null,
      serviceCompleted: isTeamJob ? null : row.request.serviceCompleted,
      setting: job.setting,
      format: job.format,
      isVirtual: job.isVirtual,
      location: job.location,
      meetingLink: job.meetingLink,
      virtualLink: job.meetingLink,
      meetingId: job.meetingId,
      passcode: job.passcode,
      accessCode: job.passcode,
      platform: job.platform,
      virtualInstructions: job.virtualInstructions,
      credentialsLocked: job.credentialsLocked,
      prepNotes: job.prepNotes,
      // A live offer's notes, scrubbed of the client's details, and the mental health yes / no (never the billing modifier).
      offerNotes: job.offerNotes,
      offerNotesRemoved: job.offerNotesRemoved,
      cancellation,
      // A billable cancelled State job only: the SRN, the place and who cancelled, for the ODHH Verification Form (lib/odhhCancellationReport.ts).
      odhhReport: odhhCancellationReport(row.request, cancellation, isStateJob),
      mentalHealth: job.mentalHealth,
      interpreterNotes: job.interpreterNotes,
      // The client's name reaches only an interpreter who is booked (null on an offer); see interpreterJobData.ts.
      clientName: job.clientName,
      groupFlags: job.groupFlags,
      details: job.details,
      onsite: job.onsite,
      // Only the program and SRN: staff-only keys (private notes, the raw email, the prior-authorization number, requester, other
      // interpreters' data) are never copied, because the view is built from an allowlist.
      data: job.data
    };
  });
}
