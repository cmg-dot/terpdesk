/**
 * Every word in the landing page's drawings (the hero's three devices and the product tour's pictures). Invented data only: no real
 * person, client, organization, address, email or phone. Interpreters are two-letter initials. Each screen label is one the real app
 * shows (tests/marketing/showcaseData.test.ts reads the app's source to prove it), except the one in EXEMPT_LABELS.
 */

export type Tone = "booked" | "partial" | "offered" | "needs";

export interface RequestRow {
  title: string;
  meta: string;
  /** The real status word, as the Requests list shows it. */
  status: string;
  tone: Tone;
  who: string;
}

export const REQUESTS_SCREEN = {
  title: "Requests & assignments",
  subtitle: "Every appointment your agency is staffing",
  action: "New request",
  tabs: [
    { label: "Upcoming", count: 6 },
    { label: "Past", count: 12 },
  ],
} as const;

export const REQUEST_ROWS: RequestRow[] = [
  { title: "Cardiology follow-up", meta: "Tue 9:00 AM · Medical · In person", status: "Fully staffed", tone: "booked", who: "SR" },
  { title: "Biology 101 lecture", meta: "Wed 1:00 PM · Education · In person", status: "Partially staffed", tone: "partial", who: "DW" },
  { title: "Telehealth session", meta: "Thu 10:30 AM · Medical · Virtual", status: "Offer awaiting response", tone: "offered", who: "GO" },
  { title: "Benefits intake", meta: "Fri 3:00 PM · Social Services · Virtual", status: "Unfilled / draft", tone: "needs", who: "" },
];

export interface CalendarEvent {
  day: number;
  startHour: number;
  endHour: number;
  title: string;
  tone: "booked" | "partial" | "needs";
}

export const CALENDAR_SCREEN: { title: string; mode: string; otherMode: string; rangeLabel: string; days: string[]; events: CalendarEvent[] } = {
  title: "Agency calendar",
  mode: "Job View",
  otherMode: "Interpreter View",
  rangeLabel: "Week of March 2",
  days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
  events: [
    { day: 1, startHour: 9, endHour: 10, title: "Cardiology follow-up", tone: "booked" },
    { day: 2, startHour: 13, endHour: 15, title: "Biology 101 lecture", tone: "partial" },
    { day: 3, startHour: 13, endHour: 14, title: "Eye exam visit", tone: "booked" },
    { day: 4, startHour: 15, endHour: 16, title: "Benefits intake", tone: "needs" },
    { day: 0, startHour: 11, endHour: 12, title: "Intake visit", tone: "booked" },
  ],
};

/** The real interpreter Home on a phone, scrolled to "Your offers" (src/app/(interpreter)/layout.tsx, interpreter-home/page.tsx, HomeOfferCard.tsx). Invented job and person. */
export const PHONE_HOME = {
  name: "Morgan Vale",
  role: "Interpreter",
  heading: "Your offers",
  countText: "1 active offer",
  offer: {
    title: "Medical appointment",
    dateLine: "THU, MAR 5 · 10:30 AM - 11:30 AM PST",
    placePrimary: "Virtual meeting",
    placeSecondary: "",
    tag: "Solo",
    respondBy: "Wed, Mar 4 · 5:00 PM PST",
    footnote: "Pending offers do not reserve time.",
    actions: ["Ask a question", "Decline", "Review", "Accept"],
  },
  nextHeading: "Upcoming bookings",
} as const;

/** The agency calendar's Day view (CalendarDayCard.tsx, the Month / Week / Day switch): full cards, so no title is cut. Invented jobs and organizations. */
export const CALENDAR_DAY = {
  title: "Agency calendar",
  mode: "Job View",
  otherMode: "Interpreter View",
  views: ["Month", "Week", "Day"],
  activeView: "Day",
  dateLine: "Wednesday, March 4, 2026",
  cards: [
    { title: "Eye exam visit", time: "9:00 AM – 10:00 AM PST", organization: "Northgate Eye Clinic", status: "Fully staffed" },
    { title: "Biology 101 lecture", time: "1:00 PM – 3:00 PM PST", organization: "Riverbend College", status: "Partially staffed" },
    { title: "Benefits intake", time: "3:30 PM – 4:30 PM PST", organization: "Pinecrest Social Services", status: "Unfilled / draft" },
  ],
} as const;

export const OFFER = {
  kicker: "Offer received",
  title: "Medical · Virtual",
  when: "Thu, 10:30 AM to 11:30 AM",
  note: "No conflicts with your calendar",
  accept: "Accept",
  decline: "Decline",
} as const;

/** The real Mileage page: two totals ("Reported for reimbursement", "Approved by agencies") and how many are not approved yet. */
export const MILEAGE = {
  heading: "Mileage",
  reported: { label: "Reported for reimbursement", miles: "42.5 mi", jobs: "3 jobs" },
  approved: { label: "Approved by agencies", miles: "30.0 mi", note: "1 not approved yet" },
} as const;

export const PHONE_WEEK = [
  { day: "Tue", title: "Cardiology follow-up", meta: "9:00 AM · In person" },
  { day: "Wed", title: "Biology 101 lecture", meta: "1:00 PM · In person" },
] as const;

/** A forwarded request email (invented, no client or patient name), the draft it becomes, and who it is offered to. */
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

export const INVOICE_PREVIEW = {
  number: "INV-0001",
  chip: "Coming soon",
  totalLabel: "Total",
  lines: [
    { date: "Mar 3", hours: "2 h", miles: "18.0 mi" },
    { date: "Mar 5", hours: "1.5 h", miles: "0.0 mi" },
  ],
} as const;

/** A drawn label the app does not show word for word. None: every drawn label is the app's own (tests/marketing/showcaseData.test.ts). */
export const EXEMPT_LABELS: { text: string; reason: string }[] = [];
