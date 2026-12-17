"use server";

import { realSetting } from "@/lib/settingLabel";
import { requireRole } from "@/lib/auth/guards";
import { db } from "@/db";
import { requests } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { isStateProgram } from "@/lib/stateJob";
import { resolveJobFormat } from "@/lib/jobFormat";
import { getIanaZone } from "@/utils/timezone";
import { resolveEditedTimes } from "@/lib/editTimes";
import { timeChangeOf } from "@/lib/timeChange";
import { recordTimeChange } from "@/lib/timeChangeLog";
import { getRequestEditLock } from "@/lib/offerLock";
import { announceEdit, detailsUpdateFlag, planEditNotice, resolveMessageRecipient } from "@/lib/jobUpdateNotice";
import { cleanInterpreterMessage, stripLockedFields } from "@/lib/bookedEditLimits";
import { bookedTimeConflict, withOriginalSchedule } from "@/lib/bookedTimeEdit";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { td_conflict } from "@/lib/availability/conflict";
import { definedOnly } from "@/lib/definedValues";
import { clampPositionCount, countFromLabel, positionFields, readPositions, resizePositions } from "@/lib/positions";
import { hasSubmittedHours, resolveOnsiteFlag } from "@/lib/onsiteSignature";

export interface UpdateRequestPayload {
  title?: string;
  appointmentTitle?: string;
  setting?: string;
  format?: string;
  location?: string;
  timeZone?: string;
  startDate?: string;
  startTime?: string;
  endDate?: string;
  endTime?: string;
  startsAt?: string | Date;
  endsAt?: string | Date;
  details?: Record<string, any>;
  onsite?: Record<string, any>;
  requester?: Record<string, any>;
  overview?: Record<string, any>;
  prepNotes?: string;
  privateNotes?: string;
  positions?: string;
  requiredPositions?: number;
  slotCount?: number;
  data?: Record<string, any>;
  status?: string;
  /** Optional note for the booked interpreter(s), included in the "Job details updated" email. */
  messageToInterpreter?: string;
  /** On a team job: which booked interpreter the message is for (the one being replied to). */
  messageRecipientId?: string;
  [key: string]: any;
}

export type UpdateRequestResult =
  | { success: true; request: typeof requests.$inferSelect; notifiedInterpreters: number }
  | { success: false; error: string };

/**
 * Full edit. Refused while an offer is live or once a booked appointment has started (enforced here on the server,
 * so opening the edit page by URL does not get around it). While an interpreter is booked, the time zone and program are
 * ignored (kept as stored); the date and times may change, if every booked interpreter is free then. Booked interpreters
 * are told what changed, plus the agency's optional message. Problems are returned, not thrown: in production a thrown
 * message is hidden from the browser.
 */
export async function updateRequestAction(requestId: string, requested: UpdateRequestPayload): Promise<UpdateRequestResult> {
  const session = await requireRole("agency");
  const rows = await db.select().from(requests).where(eq(requests.id, requestId));
  if (!rows || rows.length === 0) {
    return { success: false, error: "This request no longer exists." };
  }
  const lock = await getRequestEditLock(requestId);
  if (lock.locked) return { success: false, error: lock.message };
  const payload = lock.booked ? stripLockedFields(requested) : requested;
  // A past job (started or ended) is a record fix: nobody is messaged or emailed about it (jobUpdateNotice.ts announceEdit).
  const message = lock.booked && !lock.past ? cleanInterpreterMessage(requested.messageToInterpreter) : undefined;
  const existing = rows[0];
  const existingData = (existing.data as any) || {};
  const existingDetails = existingData.details || {};
  const existingOnsite = existingData.onsite || {};
  const existingRequester = existingData.requester || {};

  // 1. Resolve Timezone & Dates
  const targetTz = payload.timeZone || payload.details?.timeZone || existingDetails.timeZone || "Pacific Time — Seattle, Los Angeles";
  const startDate = payload.startDate || payload.details?.startDate || existingDetails.startDate;
  const startTime = payload.startTime || payload.details?.startTime || existingDetails.startTime;
  const endDate = payload.endDate || payload.details?.endDate || existingDetails.endDate || startDate;
  const endTime = payload.endTime || payload.details?.endTime || existingDetails.endTime;

  // The job's current times come from the one resolver every screen uses, so a save that leaves the times alone writes back exactly what was shown.
  const { startsAt: startsAtIso, endsAt: endsAtIso } = resolveEditedTimes(existing, { startDate, startTime, endDate, endTime, startsAt: payload.startsAt, endsAt: payload.endsAt }, targetTz);

  if (new Date(endsAtIso).getTime() <= new Date(startsAtIso).getTime()) {
    return { success: false, error: "The end time must be after the start time." };
  }

  // 2. Resolve Title, Setting, Format, and Location
  const newTitle = payload.appointmentTitle || payload.title || existing.title;
  const newSetting = realSetting(payload.setting) || realSetting(payload.details?.setting) || realSetting(existingData.setting) || realSetting(existingDetails.setting);
  // Nothing sent and nothing saved: the one format rule (a meeting link means online), never a blind "In person".
  const newFormat = payload.format || payload.details?.format || payload.modality || existingData.format || existingDetails.format || resolveJobFormat(existingData).display;
  const isVirtual = newFormat.toLowerCase().includes('virtual');

  const newVenue = payload.onsite?.venue || payload.venue || existingOnsite.venue;
  const newAddress = payload.onsite?.address || payload.address || existingOnsite.address;
  const newLocation = isVirtual
    ? "Virtual"
    : (newVenue ? (newAddress ? `${newVenue} · ${newAddress}` : newVenue) : (newAddress || existingData.location || "Location pending"));

  // What the edit form sent wins, but only while nobody is booked: once someone is, positions are added and removed in Staffing
  // (addSlot / removeSlot), which check bookings and offers. Then the form's number is ignored, so a stale form can't undo it.
  const sentCount = payload.slotCount ?? payload.details?.slotCount ?? payload.requiredPositions ?? countFromLabel(payload.positions ?? payload.details?.positions);
  const resized = sentCount !== undefined && !lock.booked && clampPositionCount(sentCount) !== readPositions(existingData).count;
  const positionData: Record<string, any> = resized ? resizePositions(existingData, sentCount) : existingData;
  const { positions: positionsStr, slotCount } = positionFields(readPositions(positionData).count);

  // 3. Assemble Overwritten Data (both top-level and cached details fields)
  const updatedDetails = {
    ...existingDetails,
    ...definedOnly(payload.details),
    setting: newSetting,
    format: newFormat,
    timeZone: targetTz,
    timezone: targetTz,
    startDate: startDate || existingDetails.startDate,
    startTime: startTime || existingDetails.startTime,
    endDate: endDate || existingDetails.endDate,
    endTime: endTime || existingDetails.endTime,
    startsAt: startsAtIso,
    endsAt: endsAtIso,
    customStartsAt: startsAtIso,
    customEndsAt: endsAtIso,
    deafParticipant: payload.details?.deafParticipant ?? payload.deafParticipant ?? existingDetails.deafParticipant,
    peopleNeeding: payload.details?.peopleNeeding ?? payload.peopleNeeding ?? existingDetails.peopleNeeding,
    commPreferences: payload.details?.commPreferences ?? payload.commPreferences ?? existingDetails.commPreferences,
    purpose: payload.details?.purpose ?? payload.purpose ?? existingDetails.purpose,
    qualifications: payload.details?.qualifications ?? payload.qualifications ?? existingDetails.qualifications,
    repeats: payload.details?.repeats ?? payload.repeats ?? existingDetails.repeats,
    recurrenceNote: payload.details?.recurrenceNote ?? payload.recurrenceNote ?? existingDetails.recurrenceNote,
    positions: positionsStr,
    requiredPositions: slotCount,
    slotCount: slotCount,
  };

  const updatedOnsite = {
    ...existingOnsite,
    ...definedOnly(payload.onsite),
    venue: newVenue,
    address: newAddress,
    building: payload.onsite?.building ?? payload.building ?? existingOnsite.building,
    parking: payload.onsite?.parking ?? payload.parking ?? existingOnsite.parking,
    entrance: payload.onsite?.entrance ?? payload.entrance ?? existingOnsite.entrance,
    contact: payload.onsite?.contact ?? payload.onsiteContactName ?? existingOnsite.contact,
    contactMethod: payload.onsite?.contactMethod ?? payload.onsiteContactPhone ?? existingOnsite.contactMethod,
  };

  const updatedRequester = {
    ...existingRequester,
    ...definedOnly(payload.requester),
    name: payload.requester?.name ?? payload.requesterName ?? existingRequester.name,
    org: payload.requester?.org ?? payload.requesterOrg ?? existingRequester.org,
    email: payload.requester?.email ?? payload.email ?? existingRequester.email,
    phone: payload.requester?.phone ?? payload.phone ?? existingRequester.phone,
    prefContact: payload.requester?.prefContact ?? payload.prefContact ?? existingRequester.prefContact,
    reqInterpreter: payload.requester?.reqInterpreter ?? payload.prefInterpreter ?? existingRequester.reqInterpreter,
    teamSuggested: payload.requester?.teamSuggested ?? payload.teamSuggested ?? existingRequester.teamSuggested,
    billOrg: payload.requester?.billOrg ?? payload.billOrg ?? existingRequester.billOrg,
    billContact: payload.requester?.billContact ?? payload.billContact ?? existingRequester.billContact,
    billEmail: payload.requester?.billEmail ?? payload.billEmail ?? existingRequester.billEmail,
    poNumber: payload.requester?.poNumber ?? payload.poNumber ?? existingRequester.poNumber,
  };

  // State job = funding program is ODHH or Apple Health. Derived here, never sent by the client.
  const isStateJob = isStateProgram(payload.data?.intake?.program ?? payload.intake?.program ?? existingData.intake?.program);
  // The on-site sign-off setting is re-resolved here, never copied from the payload: it is off for a state job and frozen once hours exist.
  const onsiteSignatureRequired = resolveOnsiteFlag({
    sent: payload.data?.onsiteSignatureRequired,
    existing: existingData.onsiteSignatureRequired,
    isStateJob,
    wasStateJob: existing.isStateJob === true,
    hoursSubmitted: hasSubmittedHours(existingData),
  });

  const updatedData = {
    ...existingData,
    // A value the form did not send (undefined) never replaces what is on file; "brief" and "intake" are merged below.
    ...definedOnly(payload.data),
    onsiteSignatureRequired,
    setting: newSetting,
    format: newFormat,
    location: newLocation,
    startsAt: startsAtIso,
    endsAt: endsAtIso,
    customStartsAt: startsAtIso,
    customEndsAt: endsAtIso,
    prepNotes: payload.prepNotes ?? existingData.prepNotes,
    privateNotes: payload.privateNotes ?? existingData.privateNotes,
    positions: positionsStr,
    requiredPositions: slotCount,
    slotCount: slotCount,
    ...(resized ? { slots: positionData.slots, slotReplacements: positionData.slotReplacements } : {}),
    repeats: payload.repeats ?? payload.details?.repeats ?? existingData.repeats,
    recurrenceNote: payload.recurrenceNote ?? payload.details?.recurrenceNote ?? existingData.recurrenceNote,
    // The forms own the hearing identity (the staff-only patient fields); every other saved brief key stays.
    brief: { ...(existingData.brief || {}), ...definedOnly(payload.data?.brief) },
    details: updatedDetails,
    onsite: updatedOnsite,
    requester: updatedRequester,
    overview: {
      ...(existingData.overview || {}),
      ...(payload.overview || {}),
      location: newLocation,
      reference: existing.id,
      status: payload.status || existing.status,
      startsAt: startsAtIso,
      endsAt: endsAtIso,
    },
    intake: {
      ...(existingData.intake || {}),
      ...definedOnly(payload.data?.intake),
      repeats: payload.repeats ?? payload.details?.repeats ?? existingData.repeats,
      recurrenceNote: payload.recurrenceNote ?? payload.details?.recurrenceNote ?? existingData.recurrenceNote,
      positions: positionsStr,
      requiredPositions: slotCount,
      slotCount: slotCount,
    }
  };

  // Retired position numbers travel with the resize (they are cleared when none are left).
  if (resized) {
    if (positionData.retiredPositions) (updatedData as Record<string, unknown>).retiredPositions = positionData.retiredPositions;
    else delete (updatedData as Record<string, unknown>).retiredPositions;
  }

  // Post-booking edit: work out what the booked interpreter(s) will see change, and flag it in this same write.
  const notice = await planEditNotice(existing, { ...existing, title: newTitle, createdAt: new Date(startsAtIso), data: updatedData });
  // The message goes to ONE booked interpreter; on a team job the agency must say which. Checked before saving.
  const recipient = resolveMessageRecipient(notice, message, requested.messageRecipientId);
  if (!recipient.ok) return { success: false, error: recipient.error };
  // Any move of the start or end, worked out from the stored instants (old and new). A booked job may move before it starts, but
  // only to a time every booked interpreter is free (bookedTimeEdit.ts); the first move keeps the booked window for billing.
  const timeChange = timeChangeOf(existing, { startsAt: startsAtIso, endsAt: endsAtIso });
  if (timeChange && notice.booked.length > 0 && !lock.past) {
    const conflict = await bookedTimeConflict({ requestId, booked: notice.booked, window: timeChange.after }, { check: td_conflict, nameOf: getInterpreterDisplayName });
    if (conflict) return { success: false, error: conflict };
  }
  const flag = lock.past ? null : detailsUpdateFlag(notice);
  const finalData = withOriginalSchedule(flag ? { ...updatedData, detailsUpdate: flag } : updatedData, timeChange, lock.booked);

  // 4. Update Database Row
  const [updated] = await db.update(requests)
    .set({
      title: newTitle,
      createdAt: new Date(startsAtIso),
      data: finalData,
      isStateJob,
      updatedAt: new Date(),
    })
    .where(eq(requests.id, requestId))
    .returning();

  // The move is recorded (old and new, Pacific Time) apart from the label diff above.
  if (timeChange) {
    await recordTimeChange({ requestId, srn: existingData.intake?.odhhSrn ?? null, change: timeChange, userId: session.user.id ?? null, userEmail: session.user.email ?? null, actorLabel: session.user.name ?? "Agency staff" });
  }

  const { notified } = await announceEdit(updated, notice, session.user.name ?? "Agency staff", recipient.message, { past: lock.past, userId: session.user.id ?? null, userEmail: session.user.email ?? null });

  // 5. Revalidate All Platform Routes
  revalidatePath(`/requests/${requestId}`);
  revalidatePath(`/requests/${requestId}/edit`);
  revalidatePath('/requests');
  revalidatePath('/clients');
  revalidatePath('/dashboard');
  revalidatePath('/calendar');
  revalidatePath('/jobs');
  revalidatePath('/interpreter-home');
  revalidatePath('/interpreter-calendar');

  return { success: true, request: updated, notifiedInterpreters: notified };
}
