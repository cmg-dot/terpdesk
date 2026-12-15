import type { ProView } from "@/lib/subscription/entitlement";

/** Everything an interpreter reads about Interpreter Pro, in one place. No em-dashes. */

export const PRO_LOCK_MESSAGE = "This needs Interpreter Pro. You can still view and export your records. Start a free trial or subscribe to add or change them.";

/** The two calls to action: the opt-in trial for someone who never subscribed, and a plain subscription for everyone else. */
export const TRIAL_CTA = "Start 14-day free trial";
export const TRIAL_TERMS = "$0 today, then $9/month after 14 days. Cancel anytime.";
export const SUBSCRIBE_CTA = "Subscribe to Interpreter Pro: $9/month";
export const ctaLabel = (view: ProView): string => (view.trialUsed ? SUBSCRIBE_CTA : TRIAL_CTA);

/** What Interpreter Pro adds, for the Settings card. Only features behind the Pro lock (sign-offs and the quarterly summary are free). */
export const PRO_BENEFITS = [
  "Invoice clients directly, with a rate card per payer",
  "Personal jobs, expenses and CEU renewals in one place",
  "Calendar feed and shareable open-times links",
] as const;

export type ProWhat = "personal jobs" | "expenses" | "glossary" | "renewals" | "calendar feed" | "open-times links" | "invoices";

/** What an interpreter on the free tier reads above each Pro screen. Their records are kept, viewable and exportable; only adding and changing stop. */
export const LOCKED_NOTICE: Record<ProWhat, string> = {
  "personal jobs": "Your personal jobs are kept, and you can still view and export them. Upgrade to add or change them.",
  expenses: "Your expenses are kept, and you can still view and export them. Upgrade to add or change them.",
  invoices:
    "Your invoices are kept: you can still view them, download their PDFs and mark a sent invoice paid. Upgrade to create or send invoices, or to change your payers and business details.",
  glossary: "Your glossary is kept, and you can still view and export it. Upgrade to add, change or import terms.",
  renewals: "Your renewal cycles and CEU log are kept, and you can still view and export them. Upgrade to add or change them.",
  "calendar feed":
    "Your calendar feed is paused. Your agency jobs stay free in terpDESK Calendar and Jobs; syncing them to an outside calendar app is part of Interpreter Pro. Upgrade to turn it back on, or revoke the link.",
  "open-times links":
    "Your open-times links are paused and show as not available until you upgrade. Your agency jobs stay free in terpDESK Calendar and Jobs. You can still revoke a link.",
};
export const LOCKED_TITLE = "This is part of Interpreter Pro";

export const daysLeftNote = (days: number): string => `${days} ${days === 1 ? "day" : "days"} left of your free trial of Interpreter Pro.`;

/** What the checkout and portal routes tell the page when they cannot send the interpreter on. */
export const CHECKOUT_PROBLEMS = {
  off: "Interpreter Pro is not available yet.",
  already_subscribed: "You already have Interpreter Pro. Use Manage billing to change or cancel it.",
  no_account: "There is no billing account to manage yet.",
  failed: "We could not reach the payment page. Please try again.",
} as const;

export interface UpgradeCopy {
  heading: string;
  lines: string[];
  showUpgrade: boolean;
  /** The Checkout button's words. */
  upgradeLabel: string;
  showManage: boolean;
}

const longDate = (iso: string | null): string | null => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }) : null;
};

export const AGENCY_FREE ="Agency jobs, hours, mileage and your profile stay free.";

/**
 * What the /upgrade page says, per state. `status` is what Stripe's return address carried: after a Checkout the page only CONFIRMS until
 * the webhook has actually made the interpreter a subscriber, because the redirect alone never grants Pro.
 */
export function upgradeCopy(view: ProView, status: "success" | "cancelled" | null): UpgradeCopy {
  const upgradeLabel = ctaLabel(view);
  if (!view.enforced) return { heading: "Interpreter Pro is not switched on yet", lines: ["Everything in terpDESK is available to you for now."], showUpgrade: false, upgradeLabel, showManage: false };
  const date = longDate(view.periodEnd);
  const subscribed = view.state !== "free";
  if (status === "success" && !subscribed) {
    return { heading: "Almost there", lines: ["Confirming your subscription. This usually takes a few seconds. Refresh this page in a moment."], showUpgrade: false, upgradeLabel, showManage: false };
  }
  const thanks = status === "success" ? ["Thank you. Interpreter Pro is on."] : [];
  const noCharge = status === "cancelled" ? ["No charge was made."] : [];
  const manage = { showUpgrade: false, upgradeLabel, showManage: true };
  switch (view.state) {
    case "trialing":
      return {
        heading: "You are on your free trial",
        lines: [...thanks, daysLeftNote(view.trialDaysLeft ?? 0), date ? `Your first $9 charge is on ${date} unless you cancel before then.` : "Your first $9 charge is when the trial ends, unless you cancel before then.", "Use Manage billing to change your card or cancel."],
        ...manage,
      };
    case "active":
      return { heading: "You have Interpreter Pro", lines: [...thanks, date ? `Renews on ${date}.` : "Renews monthly.", "Use Manage billing to change your card or cancel."], ...manage };
    case "canceling":
      return { heading: date ? `Interpreter Pro ends on ${date}` : "Interpreter Pro is ending", lines: [...thanks, "You keep Interpreter Pro until then. Use Manage billing to keep it going."], ...manage };
    case "past_due":
      return { heading: "Your last payment did not go through", lines: ["Update your card in the billing portal to keep Interpreter Pro. Your records and your agency work are safe either way."], ...manage };
    default:
      return {
        heading: view.trialUsed ? "Subscribe to Interpreter Pro" : "Try Interpreter Pro free for 14 days",
        lines: [
          ...noCharge,
          view.trialUsed ? "Interpreter Pro is $9 a month." : TRIAL_TERMS,
          "Without Interpreter Pro, records you already have are kept and you can view and export them. Subscribe to add or change them, and to use your calendar feed and open-times links.",
          AGENCY_FREE,
        ],
        showUpgrade: true,
        upgradeLabel,
        showManage: false,
      };
  }
}

/** The Interpreter Pro card on /interpreter-settings: one line and the link to /upgrade. */
export function settingsCopy(view: ProView): { line: string; link: string } {
  if (view.state !== "free") return { line: `${upgradeCopy(view, null).heading}.`, link: "Manage billing" };
  return { line: view.trialUsed ? "Interpreter Pro is $9 a month." : TRIAL_TERMS, link: ctaLabel(view) };
}
