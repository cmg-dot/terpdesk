import { buildTerpDeskEmail, emailActionCard, emailButton, escapeHtml } from "@/lib/emailTemplate";
import { sendEmail } from "@/lib/timesheetEmail";

/**
 * The three emails of an agency-requested sign-in email change (src/app/actions/emailChange.ts): the approve link to the current
 * address, the confirm link to the new one, and the notice to the old one afterwards. Account mail: never muted by the roster switch.
 * Outside production the link is logged and nothing is sent, as the other account links do. SERVER ONLY.
 */

export type EmailChangeEmailSpec =
  | { kind: "approve"; link: string; newEmail: string; agencyName: string }
  | { kind: "confirm"; link: string }
  | { kind: "changed"; maskedNewEmail: string };

/** "jordan.ellis@agency.org" becomes "j***@agency.org": enough to recognise, not enough to copy. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return `${(local ?? "").slice(0, 1)}***@${domain ?? ""}`;
}

function content(spec: EmailChangeEmailSpec): { subject: string; lines: string[]; button: { label: string; url: string } | null; footer: string } {
  if (spec.kind === "approve") {
    return {
      subject: "Approve a change to your terpDESK sign-in email",
      lines: [
        `${spec.agencyName} asked to change the email you sign in to terpDESK with to ${spec.newEmail}.`,
        "Whoever uses that address will be able to reset your password and open your account, including your private records (CEUs, invoices, mileage).",
        "Approve only if that inbox is yours alone. We will then send a link to the new address to finish the change.",
      ],
      button: { label: "Approve the change", url: spec.link },
      footer: "Nothing changes unless you approve. This link expires in 3 days.",
    };
  }
  if (spec.kind === "confirm") {
    return {
      subject: "Confirm your new terpDESK sign-in email",
      lines: ["Confirm this address to make it the email you sign in to terpDESK with. Your password stays the same."],
      button: { label: "Confirm this address", url: spec.link },
      footer: "This link expires in 24 hours. If you were not expecting it, you can ignore this email.",
    };
  }
  return {
    subject: "Your terpDESK sign-in email was changed",
    lines: [`The email you sign in to terpDESK with is now ${spec.maskedNewEmail}. You were signed out everywhere.`, "If you did not approve this, contact your agency."],
    button: null,
    footer: "This is a security notice. There is nothing to do if you made this change.",
  };
}

export function buildEmailChangeEmail(spec: EmailChangeEmailSpec): { subject: string; html: string; text: string } {
  const { subject, lines, button, footer } = content(spec);
  const body = [
    `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${escapeHtml(subject)}</h1>`,
    ...lines.map((line) => `<p style="margin:0 0 12px;">${escapeHtml(line)}</p>`),
    ...(button ? [emailActionCard(`<p style="margin:0;">${emailButton(button.label, button.url)}</p>`)] : []),
    `<p style="margin:0;font-size:13px;color:#6B7280;">${escapeHtml(footer)}</p>`,
  ].join("\n");
  const html = buildTerpDeskEmail({ title: subject, preheader: lines[0], bodyContent: body });
  const text = [...lines, "", ...(button ? [`${button.label}: ${button.url}`, ""] : []), footer].join("\n");
  return { subject, html, text };
}

async function deliver(to: string, spec: EmailChangeEmailSpec): Promise<void> {
  const mail = buildEmailChangeEmail(spec);
  if (process.env.NODE_ENV !== "production") {
    if (spec.kind !== "changed") console.log(["", `=== EMAIL CHANGE ${spec.kind.toUpperCase()} LINK ===`, spec.link, "====================", ""].join("\n"));
    return;
  }
  await sendEmail(to, mail.subject, mail.html, mail.text, { purpose: "account", from: process.env.EMAIL_ACCOUNT_FROM_ADDRESS?.trim() || undefined });
}

export const emailChangeMailer = {
  approve: (to: string, link: string, newEmail: string, agencyName: string): Promise<void> => deliver(to, { kind: "approve", link, newEmail, agencyName }),
  confirm: (to: string, link: string): Promise<void> => deliver(to, { kind: "confirm", link }),
  changed: (to: string, maskedNewEmail: string): Promise<void> => deliver(to, { kind: "changed", maskedNewEmail }),
};
