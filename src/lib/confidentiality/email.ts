import { buildTerpDeskEmail, emailActionCard, emailHeroButton, escapeHtml } from "@/lib/emailTemplate";

/**
 * The confidentiality agreement reminder (Phase 41, Batch 3). It names the period and links to the signing page; the agreement itself is
 * read and signed in terpDESK, never sent by email.
 */

const BUTTON = "Review and sign";

export function buildConfidentialityReminderEmail(p: { name: string; periodLabel: string; url: string; overdue: boolean }): { subject: string; html: string; text: string } {
  const heading = `${p.overdue ? "Your confidentiality agreement is overdue" : "Time to renew your confidentiality agreement"}${p.name ? `, ${p.name}` : ""}`;
  const intro = `Your agency asks every interpreter to review and sign its confidentiality agreement for ${p.periodLabel}. It takes a minute in terpDESK.`;
  const note = "Signing it never affects your offers or bookings.";
  const html = buildTerpDeskEmail({
    title: "Confidentiality agreement",
    preheader: `Please sign the confidentiality agreement for ${p.periodLabel}.`,
    bodyContent: `
      <h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 4px;">${escapeHtml(intro)}</p>
      ${emailActionCard(emailHeroButton(BUTTON, p.url))}
      <p style="margin:0;font-size:13px;color:#6B7280;">${escapeHtml(note)}</p>`,
  });
  const text = [`${heading}.`, "", intro, "", `${BUTTON}: ${p.url}`, "", note].join("\n");
  return { subject: "Confidentiality agreement to sign - terpDESK", html, text };
}
