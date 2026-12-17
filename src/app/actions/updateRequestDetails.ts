"use server";

import { realSetting } from "@/lib/settingLabel";
import { requireRole } from "@/lib/auth/guards";
import { db } from "@/db";
import { requests } from "@/db/schema";
import type { RequestData } from "@/db/schema";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { resolveEditedTimes } from "@/lib/editTimes";
import { timeChangeOf } from "@/lib/timeChange";
import { recordTimeChange } from "@/lib/timeChangeLog";
import { getRequestEditLock } from "@/lib/offerLock";
import { announceEdit, detailsUpdateFlag, planEditNotice, resolveMessageRecipient } from "@/lib/jobUpdateNotice";
import { cleanInterpreterMessage, stripLockedFields } from "@/lib/bookedEditLimits";
import { bookedTimeConflict, withOriginalSchedule } from "@/lib/bookedTimeEdit";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { td_conflict } from "@/lib/availability/conflict";

export interface UpdateRequestDetailsPayload {
  requestId: string;
  /** Optional note for the booked interpreter(s), included in the "Job details updated" email. */
  messageToInterpreter?: string;
  /** On a team job: which booked interpreter the message is for (the one being replied to). */
  messageRecipientId?: string;
  setting?: string;
  format?: string;
  location?: string;
  venue?: string;
  address?: string;
  building?: string;
  contact?: string;
  contactMethod?: string;
  meetingLink?: string;
  meetingId?: string;
  passcode?: string;
  platform?: string;
  virtualInstructions?: string;
  startDate?: string;
  startTime?: string;
  endDate?: string;
  endTime?: string;
  timeZone?: string;
  startsAt?: string | Date;
  endsAt?: string | Date;
}

/** The parts of the stored job this edit reads; every other key is carried over untouched. */
type Loose = Record<string, unknown>;
type Text = string | null | undefined;
type StoredDetails = Loose & {
  format?: string; setting?: string; timeZone?: string; startDate?: string; startTime?: string; endDate?: string; endTime?: string;
  meetingLink?: Text; virtualLink?: Text; passcode?: Text; accessCode?: Text; meetingId?: Text; platform?: Text; virtualInstructions?: Text;
};
type StoredOnsite = Loose & { venue?: Text; address?: Text; building?: Text; contact?: Text; contactMethod?: Text };
type StoredData = Loose & { details?: StoredDetails; onsite?: StoredOnsite; overview?: Loose; format?: string; setting?: string; intake?: { odhhSrn?: string | null } };

export type UpdateRequestDetailsResult =
  | { success: true; request: typeof requests.$inferSelect; notifiedInterpreters: number }
  | { success: false; error: string };

/**
 * Quick edit. Same lock as "Edit assignment" (see offerLock.ts), enforced here on the server. While an interpreter is
 * booked, the time zone is ignored, and a new date or time is saved only if every booked interpreter is free then. Booked interpreters are told what changed, plus the optional message. Problems are returned, not thrown: in production a thrown message is hidden from the browser.
 */
export async function updateRequestDetails(requested: UpdateRequestDetailsPayload): Promise<UpdateRequestDetailsResult> {
  const session = await requireRole("agency");
  const rows = await db.select().from(requests).where(eq(requests.id, requested.requestId));
  if (!rows || rows.length === 0) {
    return { success: false, error: "This request no longer exists." };
  }
  const existing = rows[0];
  const lock = await getRequestEditLock(requested.requestId);
  if (lock.locked) return { success: false, error: lock.message };
  // While an interpreter is booked, the time zone is ignored (kept as stored); the date and times may change.
  const payload = lock.booked ? stripLockedFields(requested) : requested;
  // A past job (started or ended) is a record fix: nobody is messaged or emailed about it (jobUpdateNotice.ts announceEdit).
  const message = lock.booked && !lock.past ? cleanInterpreterMessage(requested.messageToInterpreter) : undefined;

  const existingData = (existing.data ?? {}) as RequestData & StoredData;
  const existingDetails: StoredDetails = existingData.details || {};
  const existingOnsite: StoredOnsite = existingData.onsite || {};

  const newFormat = payload.format || existingDetails.format || existingData.format || "Virtual";
  const newSetting = realSetting(payload.setting) || realSetting(existingDetails.setting) || realSetting(existingData.setting);
  const isVirtual = newFormat.toLowerCase().includes('virtual');

  const newMeetingLink = payload.meetingLink !== undefined ? payload.meetingLink : (existingDetails.meetingLink || existingDetails.virtualLink || null);
  const newPasscode = payload.passcode !== undefined ? payload.passcode : (existingDetails.passcode || existingDetails.accessCode || null);
  const newMeetingId = payload.meetingId !== undefined ? payload.meetingId : (existingDetails.meetingId || null);
  const newPlatform = payload.platform !== undefined ? payload.platform : (existingDetails.platform || (newMeetingLink?.includes('zoom') ? 'Zoom' : 'Virtual'));
  const newVirtualInstructions = payload.virtualInstructions !== undefined ? payload.virtualInstructions : (existingDetails.virtualInstructions || null);

  const newVenue = payload.venue !== undefined ? payload.venue : (payload.location !== undefined ? payload.location : existingOnsite.venue);
  const newAddress = payload.address !== undefined ? payload.address : existingOnsite.address;
  const newBuilding = payload.building !== undefined ? payload.building : existingOnsite.building;
  const newContact = payload.contact !== undefined ? payload.contact : existingOnsite.contact;
  const newContactMethod = payload.contactMethod !== undefined ? payload.contactMethod : existingOnsite.contactMethod;

  const newLocation = isVirtual
    ? (newPlatform ? `${newPlatform} (Virtual)` : "Virtual")
    : (newVenue ? (newAddress ? `${newVenue} · ${newAddress}` : newVenue) : (newAddress || "Location pending"));

  // Resolve Timezone & Dates
  const targetTz = payload.timeZone || existingDetails.timeZone || "Pacific Time — Seattle, Los Angeles";
  const startDate = payload.startDate || existingDetails.startDate;
  const startTime = payload.startTime || existingDetails.startTime;
  const endDate = payload.endDate || existingDetails.endDate || startDate;
  const endTime = payload.endTime || existingDetails.endTime;

  // The job's current times come from the one resolver every screen uses, so a save that leaves the times alone writes back exactly what was shown.
  const { startsAt: startsAtIso, endsAt: endsAtIso } = resolveEditedTimes(
    existing,
    { startDate: payload.startDate, startTime: payload.startTime, endDate: payload.endDate, endTime: payload.endTime, startsAt: payload.endsAt ? payload.startsAt : undefined, endsAt: payload.endsAt },
    targetTz,
  );

  if (new Date(endsAtIso).getTime() <= new Date(startsAtIso).getTime()) {
    return { success: false, error: "The end time must be after the start time." };
  }

  const updatedData = {
    ...existingData,
    setting: newSetting,
    format: newFormat,
    location: newLocation,
    startsAt: startsAtIso,
    endsAt: endsAtIso,
    customStartsAt: startsAtIso,
    customEndsAt: endsAtIso,
    details: {
      ...existingDetails,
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
      meetingLink: newMeetingLink,
      virtualLink: newMeetingLink,
      passcode: newPasscode,
      accessCode: newPasscode,
      meetingId: newMeetingId,
      platform: newPlatform,
      virtualInstructions: newVirtualInstructions,
    },
    onsite: {
      ...existingOnsite,
      venue: newVenue,
      address: newAddress,
      building: newBuilding,
      contact: newContact,
      contactMethod: newContactMethod,
    },
    overview: {
      ...(existingData.overview || {}),
      location: newLocation,
      reference: existing.id,
      status: existing.status,
      startsAt: startsAtIso,
      endsAt: endsAtIso,
    }
  };

  // Post-booking edit: work out what the booked interpreter(s) will see change, and flag it in this same write.
  const notice = await planEditNotice(existing, { ...existing, createdAt: new Date(startsAtIso), data: updatedData });
  // The message goes to ONE booked interpreter; on a team job the agency must say which. Checked before saving.
  const recipient = resolveMessageRecipient(notice, message, requested.messageRecipientId);
  if (!recipient.ok) return { success: false, error: recipient.error };
  // A booked job may move before it starts, but only to a time every booked interpreter is free (bookedTimeEdit.ts); the first
  // move keeps the booked window for billing.
  const timeChange = timeChangeOf(existing, { startsAt: startsAtIso, endsAt: endsAtIso });
  if (timeChange && notice.booked.length > 0 && !lock.past) {
    const conflict = await bookedTimeConflict({ requestId: requested.requestId, booked: notice.booked, window: timeChange.after }, { check: td_conflict, nameOf: getInterpreterDisplayName });
    if (conflict) return { success: false, error: conflict };
  }
  const flag = lock.past ? null : detailsUpdateFlag(notice);
  const finalData = withOriginalSchedule(flag ? { ...updatedData, detailsUpdate: flag } : updatedData, timeChange, lock.booked);

  const [updated] = await db.update(requests)
    .set({
      createdAt: new Date(startsAtIso),
      data: finalData,
      updatedAt: new Date()
    })
    .where(eq(requests.id, payload.requestId))
    .returning();

  // Any move of the start or end is recorded (old and new, Pacific Time), apart from the label diff above.
  if (timeChange) {
    await recordTimeChange({ requestId: payload.requestId, srn: existingData.intake?.odhhSrn ?? null, change: timeChange, userId: session.user.id ?? null, userEmail: session.user.email ?? null, actorLabel: session.user.name ?? "Agency staff" });
  }

  const { notified } = await announceEdit(updated, notice, session.user.name ?? "Agency staff", recipient.message, { past: lock.past, userId: session.user.id ?? null, userEmail: session.user.email ?? null });

  revalidatePath(`/requests/${payload.requestId}`);
  revalidatePath('/requests');
  revalidatePath('/dashboard');
  revalidatePath('/calendar');
  revalidatePath('/jobs');
  revalidatePath('/interpreter-home');
  revalidatePath('/interpreter-calendar');

  return { success: true, request: updated, notifiedInterpreters: notified };
}
