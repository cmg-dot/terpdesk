/** Everything an interpreter reads about Interpreter Pro, in one place. No em-dashes. */

export const PRO_LOCK_MESSAGE = "This needs Interpreter Pro, and your free trial has ended. You can still view and export your records. Upgrade to add or change them.";

export type ProWhat = "personal jobs" | "expenses" | "glossary" | "renewals" | "calendar feed" | "open-times links";

/** What a lapsed interpreter reads above each Pro screen. Their records are kept, viewable and exportable; only adding and changing stop. */
export const LOCKED_NOTICE: Record<ProWhat, string> = {
  "personal jobs": "Your personal jobs are kept, and you can still view and export them. Upgrade to add or change them.",
  expenses: "Your expenses are kept, and you can still view and export them. Upgrade to add or change them.",
  glossary: "Your glossary is kept, and you can still view and export it. Upgrade to add, change or import terms.",
  renewals: "Your renewal cycles and CEU log are kept, and you can still view and export them. Upgrade to add or change them.",
  "calendar feed":
    "Your calendar feed is paused. Your agency jobs stay free in terpDESK Calendar and Jobs; syncing them to an outside calendar app is part of Interpreter Pro. Upgrade to turn it back on, or revoke the link.",
  "open-times links":
    "Your open-times links are paused and show as not available until you upgrade. Your agency jobs stay free in terpDESK Calendar and Jobs. You can still revoke a link.",
};
export const LOCKED_TITLE = "Your free trial of Interpreter Pro has ended";
export const UPGRADE_LINK_TEXT = "Upgrade to Interpreter Pro";

export const daysLeftNote = (days: number): string => `${days} ${days === 1 ? "day" : "days"} left of your free trial of Interpreter Pro.`;

/** What the checkout and portal routes tell the page when they cannot send the interpreter on. */
export const CHECKOUT_PROBLEMS = {
  off: "Interpreter Pro is not available yet.",
  already_subscribed: "You already have Interpreter Pro. Use Manage billing to change or cancel it.",
  no_account: "There is no billing account to manage yet.",
  failed: "We could not reach the payment page. Please try again.",
} as const;
