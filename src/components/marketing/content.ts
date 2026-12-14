/**
 * Everything the landing page says, in one place, so Christy and Kari can read and sign it off, and a test can check it. Plain words,
 * short sentences. Every statement about security or privacy is a CLAIM with the document it comes from. Never here: "HIPAA compliant",
 * "zero PHI", a price, a guarantee, an em-dash (tests/marketing/content.test.ts fails on them). A feature that is built but not yet on
 * the live site is `soon`; flipping it to `live` is the whole change.
 */

export type FeatureStatus = "live" | "soon";
export interface Feature {
  id: string;
  title: string;
  body: string;
  status: FeatureStatus;
  /** Part of Interpreter Pro (the interpreter's own workspace); everything else is free. Shown as a chip, never with a price. */
  pro?: true;
}
export interface Step {
  title: string;
  body: string;
}
export type Audience = "agencies" | "interpreters";

export const HERO = {
  eyebrow: "For interpreting agencies and the interpreters they work with",
  headline: ["Your interpreting business.", "One place."],
  agencies: "Requests, staffing and hours for your agency, with every interpreter and every job in view.",
  interpreters: "Your offers, calendar, mileage and your own records, with every agency you work for, side by side.",
} as const;

export const NAV = [
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Demo", href: "#demo" },
  { label: "Security", href: "#security" },
] as const;

export const AUDIENCES: Record<Audience, { label: string; promise: string; note?: string; features: Feature[]; steps: Step[] }> = {
  agencies: {
    label: "Agencies",
    promise: "Run your agency from one workspace: from the first request to approved hours.",
    features: [
      { id: "requests", title: "Requests in one place", body: "Requests arrive from a form or a forwarded email, and become drafts your staff review before anything is offered.", status: "live" },
      { id: "staffing", title: "Staffing and offers", body: "Offer a job to the interpreters you choose, see who answered, and book with conflicts checked against their calendars.", status: "live" },
      { id: "hours", title: "Hours review", body: "Interpreters submit their hours. Staff review, correct and approve them before anything is billed.", status: "live" },
      { id: "billing", title: "Billing preparation", body: "Approved hours turn into billing lines under your rules, with mileage and travel time where they apply.", status: "soon" },
      { id: "roster", title: "Your interpreter roster", body: "Interpreters join with your agency code and you approve each one. Each agency sees only its own work with an interpreter.", status: "live" },
      { id: "calendar", title: "One calendar", body: "Every booked job and every interpreter's open time, in one view for your team.", status: "live" },
    ],
    steps: [
      { title: "A request arrives", body: "From your website form or a forwarded email. It lands as a draft." },
      { title: "Staff review and offer", body: "Check the details, then offer the job to the interpreters you pick." },
      { title: "Interpreters answer", body: "They accept or decline from the app or an email link. Double bookings are caught." },
      { title: "Hours reviewed and approved", body: "Review the submitted hours, correct them if needed, and approve them." },
    ],
  },
  interpreters: {
    label: "Interpreters",
    promise: "Everything about your work in one place: your offers, your time, and your own records.",
    note: "Agency work is always free: your agency jobs, hours, mileage and your profile. The tools marked Interpreter Pro are for your own work, and start with a 14-day free trial.",
    features: [
      { id: "offers", title: "Offers and availability", body: "See offers from every agency you work with, accept or decline, and say when you are open.", status: "live" },
      { id: "calendar-mileage", title: "Calendar and mileage", body: "Your jobs in one calendar, with the miles you drive kept for you.", status: "live" },
      { id: "prep", title: "Prep materials", body: "The details and prep for a job are with the job, ready before you arrive.", status: "live" },
      { id: "records", title: "Your own work records", body: "Log your own jobs, expenses, CEUs and glossary. They are private to you: agencies never see them.", status: "live", pro: true },
      { id: "sharing", title: "Calendar feed and open times", body: "Subscribe to your jobs in your phone's calendar, or share your open times with a link you can turn off.", status: "live", pro: true },
      { id: "personal-invoices", title: "Personal invoices", body: "Turn your own jobs into numbered invoices for the organizations you bill directly.", status: "live", pro: true },
    ],
    steps: [
      { title: "An agency offers you a job", body: "You see it in the app, or in an email with a link." },
      { title: "You answer", body: "Accept or decline. Your calendar is checked so you are not double booked." },
      { title: "You do the job and submit hours", body: "Your hours and miles go to the agency for review." },
      { title: "Your own records stay yours", body: "With Interpreter Pro, your personal jobs, expenses and notes are kept for you alone." },
    ],
  },
};

export interface Claim {
  id: string;
  text: string;
  /** The document this statement is taken from. */
  source: string;
}

export const CLAIMS: Claim[] = [
  { id: "separate-workspaces", text: "Agency and interpreter workspaces are separate. An agency sees only its own work with an interpreter.", source: "/agencies page copy" },
  { id: "auto-sign-out", text: "You are signed out automatically after 30 minutes without activity.", source: "security.md section 5" },
  { id: "email-content", text: "Emails to interpreters carry a short summary: the date and time, a general setting such as Medical or Legal, and the format. An offer email may name the organization. They never carry the location, a client's or patient's name, or notes.", source: "security.md section 4" },
  { id: "log-scrubbing", text: "Our server logs are scrubbed, so the contents of records are not written to them.", source: "security.md section 4" },
  { id: "email-import", text: "Email import uses programmed text-matching rules, not AI. Forwarded messages and attachments are removed from temporary AWS storage within 7 days.", source: "Privacy Policy" },
  { id: "hosting", text: "terpDESK runs on Amazon Web Services (database, email and file storage) and Vercel (hosting).", source: "Privacy Policy" },
];

export const SECURITY = {
  heading: "Built to keep client information where it belongs",
  intro: "These statements come from our Privacy Policy and our own security rules.",
} as const;

export interface TourRow {
  id: "intake" | "roster" | "hours" | "website" | "standalone";
  title: string;
  /** The first words of the title, set in bold; the rest of the title is set light. */
  lead: string;
  body: string;
  bullets: string[];
  caption: string;
}

/** The product tour: five workflows, each with a picture. Same rules as the rest of this file (claims only, no prices). */
export const TOUR_HEADING = "See how the work moves";

/** Whether billing preparation and personal invoices are still `Coming soon`: read from the features grid above, so flipping a feature to `live` there is the whole change. */
const featureStatus = (audience: Audience, id: string): FeatureStatus => AUDIENCES[audience].features.find((f) => f.id === id)?.status ?? "soon";
export const TOUR_STATUS = { billing: featureStatus("agencies", "billing"), invoices: featureStatus("interpreters", "personal-invoices") } as const;

export function buildTour(s: { billing: FeatureStatus; invoices: FeatureStatus }): TourRow[] {
  return [
    {
      id: "intake",
      title: "From a forwarded email to a staffed job",
      lead: "From a forwarded email",
      body: "Forward a request email and it becomes a draft. Your staff review it, then it is offered to the interpreters you choose.",
      bullets: ["Requests also arrive from your website form.", "Email import uses programmed text-matching rules, not AI.", "Nothing is offered until staff have reviewed the draft."],
      caption: "A request email, the draft it becomes, and the offer. Invented data.",
    },
    {
      id: "roster",
      title: "Your roster, with the rules built in",
      lead: "Your roster,",
      body: "Interpreters join with your agency code and you approve each one. Each agency sees only its own work with an interpreter.",
      bullets: ["Search and filter your roster, including by credentials.", "Each interpreter's credentials show on their card.", "ODHH travel-time rules are built in."],
      caption: "The agency's Interpreters page, a real screen with invented people, and the travel-time rule.",
    },
    {
      id: "hours",
      title: "Hours reviewed before anything is billed",
      lead: "Hours reviewed",
      body: "Interpreters submit their hours from the app or an emailed link. Staff see the scheduled time beside the actual time, then review it, ask for corrections if needed, and approve it.",
      bullets: [
        "A difference from the booking is shown on the row.",
        "Approval records the service. It does not create pay or an invoice.",
        s.billing === "soon" ? "Billing preparation from approved hours is coming soon." : "Billing preparation turns approved hours into billing lines.",
      ],
      caption: "The Hours review page: scheduled time beside actual time. A real screen with invented people.",
    },
    {
      id: "website",
      title: "Website requests arrive ready to review",
      lead: "Website requests",
      body: "Your website's request form sends each request to terpDESK as a draft for staff review, so nothing is retyped.",
      bullets: ["Guest requests wait in a Website requests list for your staff.", "No interpreter is confirmed until staff create and staff the appointment.", "Interpreters can share their open times with a read-only link they control, and the link expires."],
      caption: "The Website requests page: guest requests waiting for staff review. A real screen with invented people.",
    },
    {
      id: "standalone",
      title: "Interpreters can work on their own too",
      lead: "Interpreters",
      body: "No agency yet? With Interpreter Pro, an interpreter can use terpDESK on their own: log personal jobs with their hours and miles, track expenses, keep CEUs and a glossary, and connect an agency later.",
      bullets: [
        "Your own jobs, expenses, CEUs and glossary are private to you.",
        "Totals show your worked hours and counted miles for the last 30 days, 90 days and all time.",
        s.invoices === "soon" ? "Personal invoices are coming soon." : "Turn your own jobs into numbered invoices for the organizations you bill directly.",
        "Interpreter Pro starts with a 14-day free trial. Agency work is always free.",
      ],
      caption: "My work and Prep on a phone: personal jobs with hours and miles, and a glossary. Real screens with invented people.",
    },
  ];
}

export const TOUR: TourRow[] = buildTour(TOUR_STATUS);

export const BADGES = [
  { id: "odhh", text: "ODHH travel-time rules built in" },
  { id: "logs", text: "PHI scrubbed from server logs" },
  { id: "sign-out", text: "Auto sign-out after 30 minutes" },
] as const;

export const FAQ: { q: string; a: string }[] = [
  { q: "Who is terpDESK for?", a: "Interpreting agencies, and the interpreters who work with them. Independent interpreters can use it on their own too, with Interpreter Pro." },
  { q: "How does an agency get started?", a: "Contact us for agency onboarding. We will talk through how your agency works and set up your workspace with you." },
  {
    q: "Can an interpreter use terpDESK without an agency?",
    a: "Yes. An interpreter account is free, and so is all your agency work. Working on your own uses Interpreter Pro: your own jobs, invoices, expenses and tax summary, CEUs, glossary, calendar feed and open-times links. It starts with a 14-day free trial. Connecting to an agency is optional and you can do it later.",
  },
  { q: "Does terpDESK read my email?", a: "No. It reads only messages you choose to forward to its import address, using programmed text-matching rules, not AI. Forwarded messages are removed from temporary storage within 7 days." },
  { q: "How is client information protected?", a: "Agency and interpreter workspaces are separate, you are signed out after 30 minutes of inactivity, emails to interpreters carry only a short summary with no client or patient names, and server logs are scrubbed. Agencies decide what they put in. Our Privacy Policy has the details." },
  {
    q: "What does it cost?",
    a: "Agency onboarding is by conversation, so contact us. For interpreters, the account and all agency work (agency jobs, hours, mileage and your profile) are free. Interpreter Pro, for your own workspace, starts with a 14-day free trial, and you can cancel anytime.",
  },
  { q: "Is there a demo?", a: "Yes. The live demo is a sandbox where every agency, client and interpreter is fictional." },
];

export const DEMO_COPY = {
  eyebrow: "See it in action",
  title: "A walkthrough of terpDESK",
  caption: "See how requests, staffing, and interpreter offers work together.",
  soundNote: "It plays with sound, and it reads fine without it. The words are written out below.",
  play: "Play the demo walkthrough",
  starting: "Starting the film",
  videoLabel: "terpDESK launch video",
  openFilm: "Open the film",
  failed: "The film could not be loaded here. Open it on its own page, or read the transcript below.",
  transcriptShow: "Read the transcript",
} as const;

/** The launch film's words, quoting its on-screen captions in order: the three acts, then the end card. (Christy's voiceover, when it comes, says the same things.) */
export const DEMO_TRANSCRIPT: string[] = [
  "Job submitted directly or forwarded email? Forward the request email. Requests in one place, read with text-matching rules, not AI. It lands as a draft. Staff review it first.",
  "You choose who gets the offer. Offers go to the interpreters you pick, with ODHH travel-time rules built in. Hours reviewed before anything is billed. Approval records the service. It does not create pay or an invoice.",
  "Your work, across your agencies. Offers: accept or decline from the app. In person for ODHH? Ask for travel time. Accepting books the job. Your agency sees your answers. Interpreters can work on their own too, with jobs, calendar and prep in one place, and CEUs and renewals that are private to you. Agencies never see them.",
  "terpDESK. Scheduling and dispatch for sign language interpreting agencies and interpreters. myterpdesk.com",
];

export const CTA = {
  contact: "Talk to us",
  contactClosing: "Contact us for agency onboarding",
  demo: "Explore live demo",
  watch: "Watch the tour",
  interpreter: "Interpreters: create your account",
  closingNote: "Tell us how your agency works and we will set up your workspace with you. Interpreters can create a free account today and try Interpreter Pro free for 14 days.",
  signIn: "Sign in",
} as const;

/** The gallery band between the hero and the tour: real screens (with invented people), two tracks, a pause control. Claims only. */
export const GALLERY = {
  heading: ["Every screen,", "one workspace."] as [string, string],
  caption: "Real terpDESK screens with invented people: the agency's desktop above, the interpreter's phone below.",
  hint: "Press to pause or resume the motion.",
  statusPaused: "Motion paused.",
  statusPlaying: "Motion playing.",
  desktopLabel: "Agency screens on a laptop",
  phoneLabel: "Interpreter screens on a phone",
} as const;
