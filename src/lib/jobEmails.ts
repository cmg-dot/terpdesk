import { eq } from "drizzle-orm";
import { db } from "@/db";
import { interpreters, requests } from "@/db/schema";
import { getBaseUrl } from "@/lib/baseUrl";
import { CLIENT_REQUESTED_EMAIL_LINE } from "@/lib/clientRequested";
import { writeAuditLog } from "@/lib/audit";
import { getInterpreterDisplayName } from "@/lib/displayName";
import { buildTerpDeskEmail, emailActionCard, emailButton, emailDetailsTable, emailHeroButton, emailSecondaryButton, escapeHtml } from "@/lib/emailTemplate";
import { billingOrganizationName, sanitizeOrganization } from "@/lib/emailOrganization";
import { createJobDetailsToken } from "@/lib/jobDetailsToken";
import { ODHH_VERIFICATION_FORM_URL } from "@/lib/odhhPortal";
import { summarizeJob } from "@/lib/jobSummary";
import type { JobSummary } from "@/lib/jobSummary";
import { sendEmail } from "@/lib/timesheetEmail";
import type { EmailOutcome } from "@/lib/timesheetEmail";
import { resolveRequestTimes } from "@/utils/timezone";

/**
 * Job emails with progressive disclosure. These emails carry the restricted summary only (title, date and time, format,
 * generic setting, role, broad program type), and no reference: the subject names the job by its date. Addresses, prep notes and materials are never emailed;
 * after acceptance they are on the secure details page that the confirmation links to. The one addition is the OFFER email's
 * Organization row, a sanitized organization name (lib/emailOrganization.ts). The setting is always one of the generic categories.
 *
 * SERVER ONLY.
 */

/**
 * The job's rows in an email. `withReference` adds the agency's APT reference, for STAFF emails only: an interpreter email never
 * carries a reference (the APT one is the agency's own, and the SRN is never emailed), it names the job by its date instead.
 */
export const summaryRows = (s: JobSummary, opts: SummaryRowOptions = {}) => [
  ...(opts.withReference ? [{ label: "Reference", value: s.reference }] : []),
  { label: "Assignment", value: s.emailTitle },
  { label: "Date", value: s.dateLabel },
  { label: "Time", value: s.timeLabel },
  { label: "Format", value: s.format },
  { label: "Setting", value: s.setting },
  { label: "Role", value: s.role },
  { label: "Program", value: (opts.billingProgram && s.billingOrganization) || s.program },
];

interface SummaryRowOptions {
  withReference?: boolean;
  /** Program names a state job's billing organization: the OFFER and BOOKING CONFIRMATION emails only (security.md). */
  billingProgram?: boolean;
}

export const summaryText = (s: JobSummary, opts: SummaryRowOptions = {}) => summaryRows(s, opts).map((r) => `${r.label}: ${r.value}`).join("\n");

/**
 * The offer email's rows: the usual restricted summary, with an Organization row after the Assignment when the job names a clean
 * one ("Seattle Children's Hospital", "DVR": lib/emailOrganization.ts). The value is sanitized here too, so no caller can put a
 * contact's name, an email address or a number in the email. Only the OFFER email has this row.
 */
export function offerRows(s: JobSummary, organization?: string | null): { label: string; value: string }[] {
  const rows = summaryRows(s, { billingProgram: true });
  const safe = sanitizeOrganization(organization);
  // Program already names the billing organization: the same organization is not repeated in its own row.
  const repeatsProgram = safe !== null && s.billingOrganization !== null && billingOrganizationName(safe)?.toLowerCase() === s.billingOrganization.toLowerCase();
  return safe && !repeatsProgram ? [rows[0], { label: "Organization", value: safe }, ...rows.slice(1)] : rows;
}

/** How an interpreter email names its job: "Job offer · Tue, Nov 18". */
export const interpreterEmailTitle = (prefix: string, s: JobSummary): string => `${prefix} · ${s.shortDate}`;

/**
 * An agency-to-interpreter notice about one booking (cancelled, removed, hours to correct), one layout for all of them: the subject and
 * title name the job by its date, the body is a line and what to do, then the restricted summary table (Assignment reads "WA ODHH
 * assignment" on a state job) and the buttons. Never a reference, an SRN, an organization, a place or notes (security.md). Pure.
 */
export function buildInterpreterNoticeEmail(params: {
  title: string;
  line: string;
  action: string;
  summary: JobSummary;
  /** The first is the main button, the rest secondary. */
  buttons: { label: string; url: string }[];
  /** Also list the links in the plain-text part. */
  linksInText?: boolean;
}): { subject: string; html: string; text: string } {
  const { title, line, action, summary: s, buttons } = params;
  const heading = interpreterEmailTitle(title, s);
  const buttonHtml = buttons
    .map((b, i) => `<p style="margin:${i === 0 ? "20px" : "12px"} 0 0;">${i === 0 ? emailButton(b.label, b.url) : emailSecondaryButton(b.label, b.url)}</p>`)
    .join("");
  const html = buildTerpDeskEmail({
    title: heading,
    preheader: `${title}: ${s.dateLabel}.`,
    bodyContent: `
        <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${escapeHtml(title)}</h1>
        <p style="margin:0 0 4px;">${escapeHtml(line)} ${escapeHtml(action)}</p>
        ${emailActionCard(`${emailDetailsTable(summaryRows(s))}${buttonHtml}`)}
        <p style="margin:0;font-size:13px;color:#6B7280;">For your clients' privacy, location and notes are never sent by email.</p>`,
  });
  const links = params.linksInText ? ["", ...buttons.map((b) => `${b.label}: ${b.url}`)] : [];
  const text = [heading, "", line, action, "", summaryText(s), ...links].join("\n");
  return { subject: `${heading} - terpDESK`, html, text };
}

export const OFFER_EMAIL_IN_PERSON_NOTE = "Click below to review the full location and address before accepting.";
export const OFFER_EMAIL_VIRTUAL_NOTE = "The meeting link is shared after you accept.";

/**
 * The offer email: restricted details plus Accept / Decline links. `deadline` is the offer's response deadline in the job's zone
 * (lib/offerDeadline.ts); the links last exactly that long. `organization` adds an Organization row when it is a clean organization
 * name (offerRows); the place, SRN, client and notes are never in the email.
 */
export function buildOfferEmail(
  s: JobSummary,
  acceptUrl: string,
  declineUrl: string,
  deadline: string | null,
  organization?: string | null,
  /** Staff marked it "Client requested" for this interpreter (lib/clientRequested.ts): one line, never the client's name. */
  options: { clientRequested?: boolean } = {},
): { subject: string; html: string; text: string } {
  const rows = offerRows(s, organization);
  // The place itself is never in the email: an in-person offer's link page shows the clinic and street address before accepting.
  const locationNote = s.isVirtual ? OFFER_EMAIL_VIRTUAL_NOTE : OFFER_EMAIL_IN_PERSON_NOTE;
  const respond = deadline ? `Please respond by ${deadline}.` : "Please respond as soon as you can.";
  const html = buildTerpDeskEmail({
    title: interpreterEmailTitle("Job offer", s),
    preheader: `A new interpreting job offer for ${s.dateLabel}. Please respond promptly.`,
    bodyContent: `
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">You have a new job offer</h1>
      ${options.clientRequested ? `<p style="margin:0 0 12px;font-weight:600;color:#92400E;">${escapeHtml(CLIENT_REQUESTED_EMAIL_LINE)}</p>` : ""}
      <p style="margin:0 0 4px;">Review the details below and respond. ${escapeHtml(locationNote)} Appointment notes and materials follow once you're booked.</p>
      ${emailActionCard(`
        ${emailDetailsTable(rows)}
        <p style="margin:20px 0 12px;">${emailButton("Accept job offer", acceptUrl)}</p>
        <p style="margin:0;">${emailSecondaryButton("Decline offer", declineUrl)}</p>
      `)}
      <p style="margin:0;font-size:13px;color:#6B7280;">No password is needed. ${escapeHtml(respond)}</p>`,
  });
  const text = [
    "You have a new interpreting job offer.",
    "",
    ...(options.clientRequested ? [CLIENT_REQUESTED_EMAIL_LINE, ""] : []),
    rows.map((r) => `${r.label}: ${r.value}`).join("\n"),
    "",
    locationNote,
    "",
    `Accept: ${acceptUrl}`,
    `Decline: ${declineUrl}`,
    "",
    `No password is needed. ${respond}`,
  ].join("\n");
  return { subject: `${interpreterEmailTitle("Job offer", s)} - terpDESK`, html, text };
}

/** "accepted": the interpreter said yes. "assigned": agency staff booked them directly, so there is nothing to answer. */
export type ConfirmationKind = "accepted" | "assigned";

const CONFIRMATION_COPY: Record<ConfirmationKind, { title: string; heading: string; intro: string; subject: string }> = {
  accepted: { title: "Booking confirmed", heading: "You're booked", intro: "Thanks for accepting. Here is your booking.", subject: "Booking confirmed" },
  assigned: {
    title: "Job assigned",
    heading: "You've been assigned to a job",
    intro: "Your agency has booked you for this job, so there is nothing to accept. Here is your booking.",
    subject: "Job assigned",
  },
};

export function buildConfirmationEmail(s: JobSummary, name: string, detailsUrl: string | null, kind: ConfirmationKind = "accepted"): { subject: string; html: string; text: string } {
  const copy = CONFIRMATION_COPY[kind];
  const detailsBlock = detailsUrl
    ? `<p style="margin:20px 0 8px;">${emailButton("View full job details", detailsUrl)}</p>
       <p style="margin:0;font-size:13px;color:#6B7280;">The exact location or meeting link, program, appointment notes and prep materials are on this private page (no password needed). Prep materials are also in the terpDESK app.</p>`
    : `<p style="margin:16px 0 0;font-size:13px;color:#6B7280;">Sign in to terpDESK to see the location, appointment notes and prep materials.</p>`;
  const html = buildTerpDeskEmail({
    title: interpreterEmailTitle(copy.title, s),
    preheader: `You're booked for ${s.dateLabel}.`,
    bodyContent: `
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${copy.heading}${name ? `, ${escapeHtml(name)}` : ""}</h1>
      <p style="margin:0 0 4px;">${copy.intro}</p>
      ${emailActionCard(`${emailDetailsTable(summaryRows(s, { billingProgram: true }))}${detailsBlock}`)}
      <p style="margin:0;font-size:13px;color:#6B7280;">For your clients' privacy, location and preparation details are never sent by email. Please don't forward this message.</p>`,
  });
  const text = [
    `${copy.heading}${name ? `, ${name}` : ""}.`,
    "",
    ...(kind === "assigned" ? [copy.intro, ""] : []),
    summaryText(s, { billingProgram: true }),
    "",
    detailsUrl
      ? `Full job details (location, program, appointment notes, prep materials): ${detailsUrl}`
      : "Sign in to terpDESK to see the location, appointment notes and prep materials.",
    "",
    "For your clients' privacy, location and preparation details are never sent by email.",
  ].join("\n");
  return { subject: `${interpreterEmailTitle(copy.subject, s)} - terpDESK`, html, text };
}

/** The external portal where ODHH interpreters report the assignment (kept exactly as the state publishes it). */
export const ODHH_ASSIGNMENT_REPORT_URL = ODHH_VERIFICATION_FORM_URL;

interface OdhhPostJobReminderInput {
  name: string;
  summary: JobSummary;
  /** The booking was cancelled with a billable outcome: the state's form reports the cancellation (Option B, 2026-12-20). */
  cancelled?: boolean;
}

/**
 * "Post-Job Action Required" for an ODHH job that has ended: submit the hours in the state portal; for a billable cancellation, report it
 * there with the service not completed. Restricted summary only (no address, client or notes). Pure.
 */
export function odhhPostJobReminderEmail(params: OdhhPostJobReminderInput): { subject: string; html: string; text: string } {
  const s = params.summary;
  const title = params.cancelled ? "Billable cancellation to report" : "Post-job action required";
  const line = params.cancelled
    ? "our ODHH assignment was cancelled with short notice, so the cancellation is billable. Please report it in the ODHH Assignment Report portal: mark the service as not completed and give the cancellation as the reason, so you are paid."
    : "our ODHH assignment has ended. Please submit your hours in the ODHH Assignment Report portal so you are paid.";
  const html = buildTerpDeskEmail({
    title: interpreterEmailTitle(title, s),
    preheader: params.cancelled ? "Your ODHH assignment was cancelled with short notice. Please report it." : "Your ODHH assignment has ended. Please submit your hours.",
    bodyContent: `
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${title}</h1>
      <p style="margin:0 0 4px;">${params.name ? `Hi ${escapeHtml(params.name)}, y` : "Y"}${escapeHtml(line)}</p>
      ${emailActionCard(`
        ${emailHeroButton("Submit via ODHH Portal", ODHH_ASSIGNMENT_REPORT_URL)}
        <p style="margin:10px 0 20px;font-size:12px;color:#6B7280;text-align:center;">Button not working? Copy this link: ${escapeHtml(ODHH_ASSIGNMENT_REPORT_URL)}</p>
        ${emailDetailsTable(summaryRows(s))}
      `)}
      <p style="margin:0;font-size:13px;color:#6B7280;">If you already submitted ${params.cancelled ? "it" : "these hours"}, you can ignore this reminder.</p>`,
  });
  const text = [
    `${title}.`,
    "",
    `Y${line}`,
    "",
    summaryText(s),
    "",
    `Submit via ODHH Portal: ${ODHH_ASSIGNMENT_REPORT_URL}`,
    "",
    `If you already submitted ${params.cancelled ? "it" : "these hours"}, you can ignore this reminder.`,
  ].join("\n");
  const subject = params.cancelled ? `Billable cancellation: report it to ODHH (${s.shortDate})` : `Post-job action required: submit your ODHH hours (${s.shortDate})`;
  return { subject, html, text };
}

/** Sends odhhPostJobReminderEmail. Throws if the email cannot be sent, so the caller can retry. */
export async function sendOdhhPostJobReminder(params: OdhhPostJobReminderInput & { to: string }): Promise<void> {
  const email = odhhPostJobReminderEmail(params);
  await sendEmail(params.to, email.subject, email.html, email.text);
}

/**
 * Sends the booking confirmation after an interpreter accepts (in the app or through the email link), is assigned
 * directly, or when staff choose "Resend details". Never throws: a failed email must not undo or block the booking.
 * Returns what happened to the email ("failed" = it could not be built or SES refused it).
 */
export async function sendBookingConfirmation(params: { requestId: string; interpreterId: string; positionNumber?: number; kind?: ConfirmationKind }): Promise<EmailOutcome | "failed"> {
  try {
    const [request] = await db
      .select({ id: requests.id, title: requests.title, createdAt: requests.createdAt, data: requests.data })
      .from(requests)
      .where(eq(requests.id, params.requestId))
      .limit(1);
    const [interpreter] = await db
      .select({ email: interpreters.email })
      .from(interpreters)
      .where(eq(interpreters.id, params.interpreterId))
      .limit(1);
    if (!request || !interpreter?.email) return "failed";

    const summary = summarizeJob(request, params.positionNumber);
    let endsAt = new Date(NaN);
    try {
      endsAt = new Date(resolveRequestTimes(request).endsAt);
    } catch {
      // Token falls back to its minimum lifetime.
    }
    const token = createJobDetailsToken({ requestId: request.id, interpreterId: params.interpreterId }, endsAt);
    const detailsUrl = token ? `${getBaseUrl()}/job-details?token=${encodeURIComponent(token)}` : null;
    const name = (await getInterpreterDisplayName(params.interpreterId).catch(() => null)) ?? "";

    const email = buildConfirmationEmail(summary, name, detailsUrl, params.kind);
    const outcome = await sendEmail(interpreter.email, email.subject, email.html, email.text);
    if (outcome === "sent") {
      await writeAuditLog({
        action: "booking_confirmation_sent",
        details: `requestId=${request.id}; interpreterId=${params.interpreterId}`,
      });
    }
    return outcome;
  } catch {
    // Never log the error object here: it can include the recipient address.
    console.error("[jobEmails] could not send the booking confirmation");
    return "failed";
  }
}
