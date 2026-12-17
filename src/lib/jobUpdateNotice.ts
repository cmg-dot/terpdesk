import { positionOfOffer } from "@/lib/positions";
import type { PositionId } from "@/lib/positions";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreters, offers } from "@/db/schema";
import { getBaseUrl } from "@/lib/baseUrl";
import { movesSchedule, scheduleUpdateNotice } from "@/lib/bookedTimeEdit";
import { offerCardTitle } from "@/lib/offerPlace";
import { writeAuditLog } from "@/lib/audit";
import { buildTerpDeskEmail, emailActionCard, emailButton, escapeHtml } from "@/lib/emailTemplate";
import { createJobDetailsToken } from "@/lib/jobDetailsToken";
import { interpreterEmailTitle } from "@/lib/jobEmails";
import { summarizeJob } from "@/lib/jobSummary";
import type { JobRequestRow, JobSummary } from "@/lib/jobSummary";
import { notifyInterpreter } from "@/lib/notifications";
import type { NotificationInput } from "@/lib/notifications";
import { AGENCY_MESSAGE_KIND, logActivity } from "@/lib/requestActivity";
import { agencyOnlyChangedSections, describeChange, diffJobForInterpreter } from "@/lib/requestChanges";
import type { JobFieldChange } from "@/lib/requestChanges";
import { sendEmail } from "@/lib/timesheetEmail";
import { ALL_BOOKED_RECIPIENTS } from "@/utils/messageRecipients";
import { resolveRequestTimes } from "@/utils/timezone";

/**
 * Post-booking edits: what changed, who is booked, and telling them.
 * `planEditNotice` runs BEFORE the save (so the request can be flagged in the same write); `announceEdit` AFTER it.
 *
 * SERVER ONLY.
 */

export interface BookedInterpreter {
  offerId: string;
  interpreterId: string;
  position: PositionId;
}

export interface EditNotice {
  changes: JobFieldChange[];
  agencySections: string[];
  booked: BookedInterpreter[];
}

/** Stored on requests.data so the interpreter's job card can show "Updated". */
export interface DetailsUpdateFlag {
  at: string;
  fields: string[];
  offerIds: string[];
}

export async function planEditNotice(before: JobRequestRow, after: JobRequestRow): Promise<EditNotice> {
  const changes = diffJobForInterpreter(before, after);
  const agencySections = agencyOnlyChangedSections(before, after);
  const rows = await db
    .select({ offerId: offers.id, interpreterId: offers.interpreterId })
    .from(offers)
    .where(and(eq(offers.requestId, before.id), eq(offers.status, "accepted")));
  const positions = ((before.data ?? {}) as { offerPositions?: Record<string, number> }).offerPositions ?? {};
  const booked = rows.map((r) => ({ ...r, position: positionOfOffer(positions, r.offerId) }));
  return { changes, agencySections, booked };
}

export function detailsUpdateFlag(notice: EditNotice): DetailsUpdateFlag | null {
  if (notice.changes.length === 0 || notice.booked.length === 0) return null;
  return { at: new Date().toISOString(), fields: notice.changes.map((c) => c.field), offerIds: notice.booked.map((b) => b.offerId) };
}

const changeLine = (c: JobFieldChange): string =>
  c.emailSafe ? describeChange(c) : `${c.field} was updated (see the secure job page)`;

/**
 * The in-app notice for one booked interpreter. A moved date or time is also a "Schedule updated" banner at the top of Home and Jobs
 * (kind booking_time_changed, naming the job's header and its new date and time); any other change stays bell-only. Pure.
 */
export function editNotification(after: JobRequestRow, b: Pick<BookedInterpreter, "offerId" | "position">, changes: readonly JobFieldChange[], withMessage: boolean): NotificationInput {
  const href = `/jobs/${b.offerId}`;
  if (movesSchedule(changes)) return { type: "job", kind: "booking_time_changed", href, ...scheduleUpdateNotice(offerCardTitle(after), summarizeJob(after, b.position), withMessage) };
  return {
    type: "job",
    href,
    title: changes.length > 0 ? "Job details updated" : "Message from the agency",
    message: changes.length > 0
      ? `The agency changed: ${changes.map((c) => c.field).join(", ")}.${withMessage ? " They also sent you a message." : ""} Open the job to review.`
      : "The agency sent you a message about this job. Open the job to read it.",
  };
}

export function buildUpdateEmail(s: JobSummary, changes: JobFieldChange[], detailsUrl: string | null, message?: string) {
  const hasChanges = changes.length > 0;
  const items = changes.map((c) => `<li style="margin:0 0 6px;">${escapeHtml(changeLine(c))}</li>`).join("");
  // The agency's own words (e.g. the answer to a clarification question). escapeHtml keeps it inert; pre-line keeps its line breaks.
  const messageBlock = message
    ? `<div style="margin:0 0 16px;padding:12px 14px;background:#F3F4F6;border-left:4px solid #0B3B32;border-radius:6px;">
         <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#6B7280;text-transform:uppercase;letter-spacing:0.04em;">Message from the agency</p>
         <p style="margin:0;white-space:pre-line;">${escapeHtml(message)}</p>
       </div>`
    : "";
  const html = buildTerpDeskEmail({
    title: interpreterEmailTitle(hasChanges ? "Job details updated" : "Message about your booking", s),
    preheader: hasChanges ? `The agency changed your booking for ${s.dateLabel}.` : `The agency sent you a message about your booking for ${s.dateLabel}.`,
    bodyContent: `
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${hasChanges ? "Job details updated" : "A message about your booking"}</h1>
      <p style="margin:0 0 12px;">${hasChanges ? "The agency changed your booking" : "The agency sent you a note about your booking"} <strong>${escapeHtml(s.emailTitle)}</strong> on ${escapeHtml(s.dateLabel)}. You're still booked.${hasChanges ? " Here is what changed:" : ""}</p>
      ${messageBlock}
      ${emailActionCard(`
        ${hasChanges ? `<ul style="margin:0;padding-left:20px;">${items}</ul>` : ""}
        ${detailsUrl ? `<p style="margin:${hasChanges ? "20px" : "0"} 0 0;">${emailButton("View job details", detailsUrl)}</p>` : ""}
      `)}
      <p style="margin:0;font-size:13px;color:#6B7280;">For your clients' privacy, location and meeting details are never sent by email. If the new details don't work for you, contact the agency.</p>`,
  });
  const text = [
    hasChanges ? `Job details updated: ${s.emailTitle} on ${s.dateLabel}` : `Message about your booking: ${s.emailTitle} on ${s.dateLabel}`,
    "",
    hasChanges ? "The agency changed your booking. You're still booked. What changed:" : "The agency sent you a note. You're still booked.",
    ...changes.map((c) => `- ${changeLine(c)}`),
    ...(message ? ["", "Message from the agency:", message] : []),
    "",
    detailsUrl ? `Job details: ${detailsUrl}` : "Sign in to terpDESK to see the job details.",
  ].join("\n");
  return { subject: `${interpreterEmailTitle(hasChanges ? "Job details updated" : "Message about your booking", s)} - terpDESK`, html, text };
}

async function emailInterpreter(after: JobRequestRow, b: BookedInterpreter, changes: JobFieldChange[], message?: string): Promise<boolean> {
  try {
    const [row] = await db.select({ email: interpreters.email }).from(interpreters).where(eq(interpreters.id, b.interpreterId)).limit(1);
    if (!row?.email) return false;
    let endsAt = new Date(Number.NaN);
    try {
      endsAt = new Date(resolveRequestTimes(after).endsAt);
    } catch {
      // Token falls back to its minimum lifetime.
    }
    const token = createJobDetailsToken({ requestId: after.id, interpreterId: b.interpreterId }, endsAt);
    const detailsUrl = token ? `${getBaseUrl()}/job-details?token=${encodeURIComponent(token)}` : null;
    const email = buildUpdateEmail(summarizeJob(after, b.position), changes, detailsUrl, message);
    // Counted as notified only when the email actually went out (a muted interpreter still sees the update in the app).
    return (await sendEmail(row.email, email.subject, email.html, email.text)) === "sent";
  } catch {
    // Never log the error object: it can include the recipient address.
    console.error("[jobUpdateNotice] could not send the job update email");
    return false;
  }
}

/**
 * An agency message and exactly who it is for: one booked interpreter (e.g. the answer to their clarification
 * question), or every booked interpreter when the agency chose "Send to all booked interpreters".
 */
export interface ScopedMessage {
  text: string;
  interpreterIds: string[];
}


/**
 * Decides who an optional agency message is for, BEFORE the edit is saved. On a team job the agency must choose:
 * one interpreter (the one being replied to) or explicitly everyone booked. It never defaults to the whole team.
 */
export function resolveMessageRecipient(
  notice: EditNotice,
  text: string | undefined,
  recipientId: unknown,
): { ok: true; message?: ScopedMessage } | { ok: false; error: string } {
  if (!text) return { ok: true };
  const bookedIds = Array.from(new Set(notice.booked.map((b) => b.interpreterId)));
  if (bookedIds.length === 0) return { ok: true };
  if (recipientId === ALL_BOOKED_RECIPIENTS) return { ok: true, message: { text, interpreterIds: bookedIds } };
  if (typeof recipientId === "string" && recipientId) {
    return bookedIds.includes(recipientId)
      ? { ok: true, message: { text, interpreterIds: [recipientId] } }
      : { ok: false, error: "That interpreter is no longer booked on this job. Choose who the message is for again." };
  }
  if (bookedIds.length === 1) return { ok: true, message: { text, interpreterIds: [bookedIds[0]] } };
  return { ok: false, error: "Choose which booked interpreter the message is for." };
}

/**
 * Logs the edit and tells the booked interpreters.
 *  - Field changes (shared job details) go to EVERY interpreter still booked on the request, re-checked right now:
 *    anyone who declined, gave back, was removed or only has a pending offer is skipped. One email per interpreter.
 *  - The optional message goes ONLY to its chosen recipients (one interpreter, or everyone booked if the agency chose
 *    that): added to their email, or sent alone if nothing changed, and stored in the activity log for each of them,
 *    where their app job page and secure job page show it.
 * Never throws: the edit is already saved.
 */
export async function announceEdit(after: JobRequestRow, notice: EditNotice, actorLabel: string | null, message?: ScopedMessage, options: { past?: boolean; userId?: string | null; userEmail?: string | null } = {}): Promise<{ notified: number }> {
  const { changes, agencySections } = notice;
  // A past job (it has started or ended): staff are fixing the record, so the change lines are kept and audited (counts only), but no
  // interpreter is emailed, notified or sent a message.
  if (options.past) {
    if (changes.length > 0) {
      await logActivity({ requestId: after.id, kind: "details_updated", audience: "shared", message: changes.length === 1 ? describeChange(changes[0]) : `Job details updated (${changes.length} changes)`, changes: changes.map(({ field, from, to }) => ({ field, from, to })), actorLabel });
    }
    if (agencySections.length > 0) await logActivity({ requestId: after.id, kind: "agency_details_updated", message: `Staff-only details updated: ${agencySections.join(", ")}`, actorLabel });
    await writeAuditLog({ userId: options.userId ?? null, userEmail: options.userEmail ?? null, action: "past_job_edited", details: `requestId=${after.id}; changes=${changes.length}; staffSections=${agencySections.length}` });
    return { notified: 0 };
  }
  const activityChanges = changes.map(({ field, from, to }) => ({ field, from, to }));
  if (changes.length > 0) {
    await logActivity({
      requestId: after.id,
      kind: "details_updated",
      audience: "shared",
      message: changes.length === 1 ? describeChange(changes[0]) : `Job details updated (${changes.length} changes)`,
      changes: activityChanges,
      actorLabel,
    });
  }
  if (agencySections.length > 0) {
    await logActivity({
      requestId: after.id,
      kind: "agency_details_updated",
      message: `Staff-only details updated: ${agencySections.join(", ")}`,
      actorLabel,
    });
  }

  // Still booked at send time (accepted offer), one entry per interpreter.
  const stillAccepted = new Set(
    (
      await db
        .select({ id: offers.id })
        .from(offers)
        .where(and(eq(offers.requestId, after.id), eq(offers.status, "accepted")))
    ).map((o) => o.id),
  );
  const seen = new Set<string>();
  const booked = notice.booked.filter((b) => {
    if (!stillAccepted.has(b.offerId) || seen.has(b.interpreterId)) return false;
    seen.add(b.interpreterId);
    return true;
  });
  // Recipients who are still booked right now; anyone who left since the form was opened is dropped.
  const messageTo = new Set((message?.interpreterIds ?? []).filter((id) => booked.some((b) => b.interpreterId === id)));
  const messageText = messageTo.size > 0 ? message?.text : undefined;

  // Stored once per recipient, so each interpreter's job pages show it and only to them.
  for (const interpreterId of Array.from(messageTo)) {
    await logActivity({
      requestId: after.id,
      kind: AGENCY_MESSAGE_KIND,
      audience: "shared",
      interpreterId,
      message: messageText ?? "",
      actorLabel,
    });
  }
  if ((changes.length === 0 && !messageText) || booked.length === 0) return { notified: 0 };

  let notified = 0;
  for (const b of booked) {
    const forThem = messageTo.has(b.interpreterId) ? messageText : undefined;
    if (changes.length === 0 && !forThem) continue;
    if (await emailInterpreter(after, b, changes, forThem)) notified += 1;
    await notifyInterpreter(b.interpreterId, editNotification(after, b, changes, Boolean(forThem)));
  }
  await writeAuditLog({
    action: "job_update_notice_sent",
    // The message text itself is never logged here, only whether one was included and for whom.
    details: `requestId=${after.id}; booked=${booked.length}; emailed=${notified}; messageFor=${messageTo.size > 0 ? Array.from(messageTo).join("|") : "none"}; fields=${changes.map((c) => c.field).join("|")}`,
  });
  return { notified };
}
