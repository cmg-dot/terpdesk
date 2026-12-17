import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreters, offers } from "@/db/schema";
import { getBaseUrl } from "@/lib/baseUrl";
import { buildTerpDeskEmail, emailActionCard, emailButton, escapeHtml } from "@/lib/emailTemplate";
import { interpreterEmailTitle } from "@/lib/jobEmails";
import { createJobDetailsToken } from "@/lib/jobDetailsToken";
import { summarizeJob } from "@/lib/jobSummary";
import type { JobRequestRow } from "@/lib/jobSummary";
import { notifyInterpreter } from "@/lib/notifications";
import { positionOfOffer } from "@/lib/positions";
import { sendEmail } from "@/lib/timesheetEmail";
import { resolveRequestTimes } from "@/utils/timezone";

/** What one announcement says. Fixed copy only: never the notes or the message themselves. */
export interface BookedAnnouncement {
  /** The notice title and the email heading ("Booking notes updated"). */
  title: string;
  /** The in-app notice line. */
  notice: string;
  /** The email's line, before " on <date>.": `<what> for your booking <title>`. */
  what: string;
  /** The email button ("Read the notes"). */
  button: string;
  /** The preheader, before " <date>.". */
  preheader: string;
  /** The plain-text link label ("Read them"), the sign-in fallback and the privacy line. */
  textLink: string;
  signIn: string;
  privacy: string;
}

const NOTES: BookedAnnouncement = {
  title: "Booking notes updated",
  notice: "The agency updated the notes for one of your bookings. Open the job to read them.",
  what: "The agency added or changed the notes for your booking",
  button: "Read the notes",
  preheader: "New notes for your booking on",
  textLink: "Read them",
  signIn: "Sign in to terpDESK to read them.",
  privacy: "For your clients' privacy, the notes are only shown in terpDESK, never by email.",
};

export const MESSAGE_ANNOUNCEMENT: BookedAnnouncement = {
  title: "New message from the agency",
  notice: "The agency sent a message about one of your bookings. Open the job to read it.",
  what: "The agency sent you a message about your booking",
  button: "Read the message",
  preheader: "A new message about your booking on",
  textLink: "Read it",
  signIn: "Sign in to terpDESK to read it.",
  privacy: "For your clients' privacy, messages are only shown in terpDESK, never by email.",
};

/**
 * Tells each interpreter booked on a job about something new on it: an in-app notice, and an email that says only that there is something
 * new (with the secure job page link), never what it says. Never throws. Returns how many emails went out. SERVER ONLY.
 */
export async function announceToBooked(request: JobRequestRow, copy: BookedAnnouncement): Promise<number> {
  let emailed = 0;
  try {
    const booked = await db
      .select({ offerId: offers.id, interpreterId: offers.interpreterId, email: interpreters.email })
      .from(offers)
      .innerJoin(interpreters, eq(interpreters.id, offers.interpreterId))
      .where(and(eq(offers.requestId, request.id), eq(offers.status, "accepted")));
    const positions = ((request.data ?? {}) as { offerPositions?: unknown }).offerPositions;
    let endsAt = new Date(Number.NaN);
    try {
      endsAt = new Date(resolveRequestTimes(request).endsAt);
    } catch {
      // The link falls back to its minimum lifetime.
    }
    for (const b of booked) {
      await notifyInterpreter(b.interpreterId, { type: "job", href: `/jobs/${b.offerId}`, title: copy.title, message: copy.notice });
      if (!b.email) continue;
      const s = summarizeJob(request, positionOfOffer(positions, b.offerId));
      const token = createJobDetailsToken({ requestId: request.id, interpreterId: b.interpreterId }, endsAt);
      const url = token ? `${getBaseUrl()}/job-details?token=${encodeURIComponent(token)}` : null;
      const title = interpreterEmailTitle(copy.title, s);
      const html = buildTerpDeskEmail({
        title,
        preheader: `${copy.preheader} ${s.dateLabel}.`,
        bodyContent: `
          <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${escapeHtml(copy.title)}</h1>
          <p style="margin:0 0 4px;">${escapeHtml(copy.what)} <strong>${escapeHtml(s.emailTitle)}</strong> on ${escapeHtml(s.dateLabel)}.</p>
          ${emailActionCard(url ? `<p style="margin:0;">${emailButton(copy.button, url)}</p>` : `<p style="margin:0;">${escapeHtml(copy.signIn)}</p>`)}
          <p style="margin:0;font-size:13px;color:#6B7280;">${escapeHtml(copy.privacy)}</p>`,
      });
      const text = [title, "", `${copy.what} on ${s.dateLabel}.`, url ? `${copy.textLink}: ${url}` : copy.signIn].join("\n");
      if ((await sendEmail(b.email, `${title} - terpDESK`, html, text)) === "sent") emailed += 1;
    }
  } catch {
    // Never log the error object: it can include a recipient address.
    console.error("[interpreterNotesNotice] could not announce to the booked interpreters");
  }
  return emailed;
}

/** The booking notes changed (actions/setInterpreterNotes.ts). */
export const announceInterpreterNotes = (request: JobRequestRow): Promise<number> => announceToBooked(request, NOTES);
