import { getBaseUrl } from "@/lib/baseUrl";
import { buildTerpDeskEmail, emailActionCard, emailButton, escapeHtml } from "@/lib/emailTemplate";
import { sendEmail } from "@/lib/timesheetEmail";

/**
 * The sign-up emails, and the invitation an agency sends from its roster. None carries a name someone typed: the sign-up form is public,
 * so anything it echoed could be used to send someone else's words from our sender (the invitation names only the configured agency). All are account mail (never muted by the roster switch or EMAIL_ALLOWLIST); silent mode
 * still stops them. SERVER ONLY.
 */

export type SignupEmailSpec =
  | { kind: "link"; link: string; claimsProfile: boolean }
  | { kind: "invite"; link: string; agencyName: string }
  | { kind: "haveAccount" }
  | { kind: "profileElsewhere" };

export interface SignupMailer {
  link(to: string, link: string, claimsProfile: boolean): Promise<void>;
  haveAccount(to: string): Promise<void>;
  profileElsewhere(to: string): Promise<void>;
  /** The agency added this person to its roster: confirm the address and choose a password (7-day link). */
  invite(to: string, link: string, agencyName: string): Promise<void>;
}

/**
 * Whether this server can send account mail at all. It depends on the server only, never on the address. Silent Mode does not stop
 * it (see sendEmail): a demo without a sender of its own does.
 */
export function canSendAccountEmail(): boolean {
  return !(process.env.NEXT_PUBLIC_DEMO_MODE === "true" && !process.env.EMAIL_FROM_ADDRESS?.trim());
}

interface Content {
  subject: string;
  lines: string[];
  buttons: { label: string; url: string }[];
  footer: string;
}

function content(spec: SignupEmailSpec): Content {
  if (spec.kind === "link") {
    return {
      subject: "Confirm your email to create your terpDESK account",
      lines: [
        "Confirm this address to finish creating your interpreter account and choose a password.",
        ...(spec.claimsProfile ? ["An agency already has an interpreter profile for this address. Confirming connects it to your account."] : []),
      ],
      buttons: [{ label: "Confirm and set password", url: spec.link }],
      footer: "This link expires in 24 hours. If you did not ask for it, you can ignore this email.",
    };
  }
  if (spec.kind === "invite") {
    return {
      subject: "You're invited to terpDESK",
      lines: [
        `${spec.agencyName} added you to its interpreter roster on terpDESK.`,
        "Confirm this address and choose a password to sign in. Your offers, jobs and calendar are then in one place.",
      ],
      buttons: [{ label: "Accept and set password", url: spec.link }],
      footer: "This link expires in 7 days. If you were not expecting it, you can ignore this email.",
    };
  }
  if (spec.kind === "haveAccount") {
    return {
      subject: "You already have a terpDESK account",
      lines: ["Someone, probably you, asked to sign up with this address. Sign in, or reset your password if you have forgotten it."],
      buttons: [
        { label: "Sign in", url: `${getBaseUrl()}/login` },
        { label: "Reset password", url: `${getBaseUrl()}/reset-password` },
      ],
      footer: "If you did not ask for this, you can ignore this email. Nothing has changed.",
    };
  }
  return {
    subject: "About your terpDESK sign-up",
    lines: ["We could not create a new account for this address because its interpreter profile is already linked to a different sign-in. Contact your agency for help."],
    buttons: [],
    footer: "If you did not ask for this, you can ignore this email. Nothing has changed.",
  };
}

export function buildSignupEmail(spec: SignupEmailSpec): { subject: string; html: string; text: string } {
  const { subject, lines, buttons, footer } = content(spec);
  const body = [
    `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;">${escapeHtml(subject)}</h1>`,
    ...lines.map((line) => `<p style="margin:0 0 12px;">${escapeHtml(line)}</p>`),
    ...(buttons.length > 0 ? [emailActionCard(buttons.map((b) => `<p style="margin:0 0 8px;">${emailButton(b.label, b.url)}</p>`).join(""))] : []),
    `<p style="margin:0;font-size:13px;color:#6B7280;">${escapeHtml(footer)}</p>`,
  ].join("\n");
  const html = buildTerpDeskEmail({ title: subject, preheader: lines[0], bodyContent: body });
  const text = [...lines, "", ...buttons.map((b) => `${b.label}: ${b.url}`), "", footer].join("\n");
  return { subject, html, text };
}

async function deliver(to: string, spec: SignupEmailSpec): Promise<void> {
  const mail = buildSignupEmail(spec);
  // Development stand-in for the email, as the other account links do. Never in production: logs must not contain live tokens.
  if (process.env.NODE_ENV !== "production") {
    if (spec.kind === "link" || spec.kind === "invite") console.log(["", `=== ${spec.kind === "invite" ? "INVITE" : "SIGN-UP"} LINK ===`, spec.link, "====================", ""].join("\n"));
    return;
  }
  await sendEmail(to, mail.subject, mail.html, mail.text, { purpose: "account", from: process.env.EMAIL_ACCOUNT_FROM_ADDRESS?.trim() || undefined });
}

export const signupMailer: SignupMailer = {
  link: (to, link, claimsProfile) => deliver(to, { kind: "link", link, claimsProfile }),
  haveAccount: (to) => deliver(to, { kind: "haveAccount" }),
  profileElsewhere: (to) => deliver(to, { kind: "profileElsewhere" }),
  invite: (to, link, agencyName) => deliver(to, { kind: "invite", link, agencyName }),
};
