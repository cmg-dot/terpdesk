/**
 * The words still drawn on the landing page: the forwarded-email picture in the tour's first row and the travel-time rule card in its second.
 * Everything else the page shows is a real screenshot (public/marketing/shots). Invented data only; initials for people.
 */

export const INTAKE = {
  from: "Forwarded to your import address",
  subject: "Interpreter needed: Thursday",
  body: ["Please provide an ASL interpreter.", "Thursday, 10:30 AM to 11:30 AM", "Format: Virtual", "Setting: Medical"],
  draft: [
    { label: "Date", value: "Thu, 10:30 AM to 11:30 AM" },
    { label: "Setting", value: "Medical" },
    { label: "Format", value: "Virtual" },
    { label: "Status", value: "Draft" },
  ],
  draftHeading: "Draft for staff review",
  offeredHeading: "Then offered to",
  offeredTo: ["SR", "DW", "GO"],
} as const;

/** From src/lib/travelEligibility.ts: only ODHH jobs where the interpreter travels (in person or hybrid) allow travel time. */
export const ROSTER_RULE = {
  title: "Travel time",
  yes: "ODHH jobs, in person or hybrid: travel time can be requested.",
  no: "Virtual jobs and other programs: no travel time is offered.",
} as const;
