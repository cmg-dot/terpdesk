/**
 * Names and address fragments that must never appear on the landing page's pictures: the real people and organizations around terpDESK, and
 * every name in the demo database's fixtures (scripts/demo/fixtures.ts). The capture checks (captureChecks.ts) and the shots persona's own
 * test both read this one list. Matched case-insensitively. Pure data.
 */
export const REAL_NAMES: readonly string[] = [
  // The agency's real people and organization.
  "Christy McDade", "Christy", "McDade", "Ralph Silva", "Ralph", "Silva", "ASL Professionals", "Kari", "Josie",
  // The demo database's interpreters, admin, clients and their contacts.
  "Marcus Bell", "Sofia Ramirez", "Hannah Cho", "Daniel Whitecloud", "Whitecloud", "Grace Okafor", "Liam Hartley", "Evergreen Demo Admin", "Elena Park",
  "Harborview", "Puget Sound", "Cascadia", "Olympic Pediatrics", "Sound Transit",
  "Dana Whitfield", "Morgan Lee", "Renee Park", "Lisa Grant", "Terrence Moody", "Alan Reyes",
];

/** Fragments of real inboxes and of the reserved or sandbox domains: none may show in a screenshot. */
export const REAL_EMAIL_FRAGMENTS: readonly string[] = ["createmygraphicsva", "gmail", "myterpdesk", "example.test", "example.org", "example.com"];
