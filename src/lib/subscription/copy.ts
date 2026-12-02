/** Everything an interpreter reads about Interpreter Pro, in one place. No em-dashes. */

export const PRO_LOCK_MESSAGE = "This needs Interpreter Pro, and your free trial has ended. You can still view and export your records. Upgrade to add or change them.";

/** What the checkout and portal routes tell the page when they cannot send the interpreter on. */
export const CHECKOUT_PROBLEMS = {
  off: "Interpreter Pro is not available yet.",
  already_subscribed: "You already have Interpreter Pro. Use Manage billing to change or cancel it.",
  no_account: "There is no billing account to manage yet.",
  failed: "We could not reach the payment page. Please try again.",
} as const;
