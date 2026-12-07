/**
 * The screenshots the landing page shows: which screen each is, who is signed in, how big the browser is, what to wait for. Pure data, read by
 * the capture script (scripts/marketing/capture.ts) and by the page (shots.ts). Desktop shots are a MacBook at 1440 by 900, mobile shots an
 * iPhone at 390 by 844, each captured at deviceScaleFactor 2 and saved pre-sized. Alt text is written here, by hand: it describes the screen
 * in plain words and names no person.
 */

export type ShotId = "desk-requests" | "desk-calendar" | "desk-interpreters" | "desk-hours" | "desk-website" | "mob-home" | "mob-jobs" | "mob-calendar" | "mob-mileage" | "mob-work" | "mob-prep";

export interface ShotSpec {
  id: ShotId;
  route: string;
  role: "agency" | "interpreter";
  device: "macbook" | "iphone";
  viewport: { width: number; height: number };
  /** A Playwright selector for content that exists only when the page has rows (never the page frame), so an empty page fails the wait. */
  waitFor: string;
  /** Selectors clicked, in order, after the page loads (the calendar's Day view is state, not an address). */
  clicks?: string[];
  /** A selector scrolled to the top of the screen before the picture is taken, and how many pixels back up from there (room for a sticky header). */
  scrollTo?: string;
  scrollOffset?: number;
  /** The saved picture's width in pixels (its height follows the page's shape). */
  outWidth: number;
  alt: string;
}

const DESK = { role: "agency", device: "macbook", viewport: { width: 1440, height: 900 }, outWidth: 1100 } as const;
const MOB = { role: "interpreter", device: "iphone", viewport: { width: 390, height: 844 }, outWidth: 780 } as const;

export const SHOTS: readonly ShotSpec[] = [
  { id: "desk-requests", route: "/requests", ...DESK, waitFor: "text=/APT-/", alt: "The terpDESK Requests and assignments board: requests grouped by status, each with its date, its interpreters and a clear staffing status." },
  { id: "desk-calendar", route: "/calendar", ...DESK, waitFor: "text=/\\d+ appointments?/", clicks: ['role=button[name=/^day$/i]'], alt: "The terpDESK agency calendar in Day view: the day's appointments as cards with the time, the organization and a status." },
  { id: "desk-interpreters", route: "/interpreters", ...DESK, waitFor: "text=Manage access", alt: "The terpDESK Interpreters page: an agency's roster with search and filters, and each interpreter's credentials, contact details and access on a card." },
  { id: "desk-hours", route: "/hours-review", ...DESK, waitFor: "text=Open appointment", alt: "The terpDESK Hours review page: submitted hours with the scheduled time beside the actual time, and the buttons to approve or ask for a correction." },
  { id: "desk-website", route: "/website-requests", ...DESK, waitFor: "text=Waiting", alt: "The terpDESK Website requests page: requests from an agency's website form waiting for staff review, each with its date, place and status." },
  { id: "mob-home", route: "/interpreter-home", ...MOB, waitFor: "text=Respond by", scrollTo: "text=Your offers", scrollOffset: 84, alt: "An interpreter's Home screen on a phone: a new job offer with its date, place and the buttons to ask a question, decline, review or accept." },
  { id: "mob-jobs", route: "/jobs", ...MOB, waitFor: "text=Offer received", alt: "An interpreter's Jobs list on a phone: offers waiting for an answer and upcoming booked jobs with their dates and places." },
  { id: "mob-calendar", route: "/interpreter-calendar", ...MOB, waitFor: "text=/Lakeshore|Pinecrest|Bayview|Metro Access|Northgate/", clicks: ['role=button[name=/^day$/i]'], alt: "An interpreter's calendar on a phone in Day view: the day's booked jobs as cards with their times and places." },
  { id: "mob-mileage", route: "/mileage", ...MOB, waitFor: "text=Physical therapy evaluation", alt: "An interpreter's Mileage page on a phone: miles reported for reimbursement and the trips behind them." },
  { id: "mob-work", route: "/my-work", ...MOB, waitFor: "text=/\\d+ jobs/", scrollTo: "text=Add a personal job", scrollOffset: 84, alt: "An interpreter's My work page on a phone: personal jobs with their hours and miles, and totals for the last 30 days, 90 days and all time." },
  { id: "mob-prep", route: "/prep", ...MOB, waitFor: "text=Audiology", alt: "An interpreter's Prep page on a phone: a glossary of terms with how each is signed, for preparing before a job." },
];

/** Pages a screenshot must never show: features production does not have live, or screens that hold account details. */
export const FORBIDDEN_ROUTES: readonly string[] = ["/billing", "/my-work/invoices", "/interpreter-settings", "/profile", "/settings"];

/** A saved picture may weigh at most this many bytes. */
export const MAX_SHOT_BYTES = 110_000;
