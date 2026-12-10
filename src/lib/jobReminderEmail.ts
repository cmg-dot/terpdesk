import { buildTerpDeskEmail, emailActionCard, emailDetailsTable, emailHeroButton, escapeHtml } from "@/lib/emailTemplate";
import { interpreterEmailTitle, summaryRows, summaryText } from "@/lib/jobEmails";
import type { JobSummary } from "@/lib/jobSummary";

/**
 * The 24-hour job reminder (Phase 41). The restricted summary only, like every interpreter email: the place, the client, notes and any
 * reference stay on the job page the button opens. SERVER ONLY.
 */

const PRIVACY = "For your clients' privacy, location and preparation details are never sent by email. Please don't forward this message.";
const SIGN_IN = "Sign in to terpDESK to see the location, appointment notes and prep materials.";
const BUTTON = "Open this job in terpDESK";

export interface JobReminderEmailInput {
  summary: JobSummary;
  /** The interpreter's name as staff see it, or "" when unknown. */
  name: string;
  /** The job in terpDESK (their login) or the private details page; null when neither can be linked. */
  jobUrl: string | null;
}

export function buildJobReminderEmail(p: JobReminderEmailInput): { subject: string; html: string; text: string } {
  const s = p.summary;
  const heading = `Your job is coming up${p.name ? `, ${p.name}` : ""}`;
  const intro = `This is a reminder that you are booked for ${s.dateLabel}, ${s.timeLabel}.`;
  const html = buildTerpDeskEmail({
    title: interpreterEmailTitle("Job reminder", s),
    preheader: `You're booked for ${s.dateLabel}, ${s.timeLabel}.`,
    bodyContent: `
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 4px;">${escapeHtml(intro)}</p>
      ${emailActionCard(`${p.jobUrl ? emailHeroButton(BUTTON, p.jobUrl) : ""}${emailDetailsTable(summaryRows(s))}${p.jobUrl ? "" : `<p style="margin:16px 0 0;font-size:13px;color:#6B7280;">${SIGN_IN}</p>`}`)}
      <p style="margin:0;font-size:13px;color:#6B7280;">${escapeHtml(PRIVACY)}</p>`,
  });
  const text = [
    `${heading}.`,
    "",
    intro,
    "",
    summaryText(s),
    "",
    p.jobUrl ? `${BUTTON}: ${p.jobUrl}` : SIGN_IN,
    "",
    PRIVACY,
  ].join("\n");
  return { subject: `${interpreterEmailTitle("Job reminder", s)} - terpDESK`, html, text };
}
