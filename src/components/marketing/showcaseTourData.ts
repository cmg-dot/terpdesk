/**
 * The words in the product tour's drawings (rows 2 to 5), kept apart from showcaseData.ts so each file stays small. Invented data only; every
 * screen label is one the real app uses (tests/marketing/showcaseData.test.ts reads the app's source to prove it). Billing preparation and
 * personal invoices are `Coming soon` until they are live on production.
 */

/** Row 2: a callout under the real roster screenshot (the roster card really shows "Credentials: …", and the list can be filtered by it). */
export const ROSTER_CALLOUT = {
  line: "Credentials: NIC Advanced",
  note: "Each card shows the interpreter's credentials, and you can filter the roster by them.",
} as const;

/** Row 3: the real Hours review row (RecordSummaryRow.tsx, ReviewActions.tsx, the page's own sentence). Invented job and interpreter. */
export const HOURS_ROW = {
  heading: "Hours review",
  note: "Reported service time awaiting your confirmation. Approval records the service; it does not create pay or an invoice.",
  record: {
    title: "Eye exam visit",
    interpreter: "Sam Rivera",
    date: "Wed, Mar 4",
    scheduled: "1 hr 0 min",
    actual: "0 hr 55 min",
    difference: "−5 min",
    mileage: "18.0 mi",
    signed: "Signed",
    status: "Awaiting review",
  },
  actions: { approve: "Approve service record", correction: "Request a correction" },
  footnote: "Approving confirms what was worked and the mileage the agency accepts. It does not calculate pay, rates or an invoice, and it never overwrites what the interpreter submitted.",
  billing: { label: "Billing preparation", chip: "Coming soon" },
} as const;

/** Row 4, left: the real Website requests list (WebsiteRequestCard.tsx, WebsiteStatusChip.tsx, the page's own sentence). Invented organization. */
export const WEBSITE_ROW = {
  heading: "Website requests",
  note: "Guest requests awaiting agency review. No interpreter is confirmed until staff create and staff the appointment.",
  card: {
    month: "MAR",
    day: "2",
    organization: "Lakeside Family Clinic",
    when: "Mon · 2:00 PM to 3:30 PM PST",
    chips: ["Medical", "In person"],
    location: "Bellingham, WA",
    team: "Team of two suggested",
    status: "Needs review",
    button: "Review",
  },
} as const;

/** Row 4, right: the real read-only open-times page an interpreter shares (OpenTimesView.tsx). Invented interpreter. */
export const OPEN_TIMES = {
  name: "Jules Okafor",
  zoneLine: "Open times · America/Los_Angeles (PST)",
  expires: "This link expires Mar 31, 2026.",
  none: "No open times",
  days: [
    { label: "Mon, Mar 2", ranges: ["9:00 AM – 12:00 PM", "1:00 PM – 4:00 PM"] },
    { label: "Tue, Mar 3", ranges: ["All day"] },
    { label: "Wed, Mar 4", ranges: [] },
  ],
} as const;

/**
 * Row 5: what an interpreter with no agency sees. My work (page.tsx, MyWorkTabs.tsx, PersonalJobRow.tsx), the CEU renewal card
 * (CycleCard.tsx, ProgressMeter.tsx, CeuPrivateBanner.tsx), the Prep page (PrepTabs.tsx, GlossaryCard.tsx). The totals are My work's own
 * (MyWorkTotals.tsx), not the Mileage page, which only counts agency jobs. The personal invoice preview reuses INVOICE_PREVIEW in showcaseData.ts. Invented job, cycle and term; the invoice stays Coming soon.
 */
export const STANDALONE = {
  workHeading: "My work",
  workNote: "Your own records, private to you: the work you do on your own, and what your work costs you.",
  tabs: ["Jobs", "Expenses"],
  job: { month: "MAR", day: "6", title: "Community workshop", when: "Fri, Mar 6, 2026 · 1:00 PM to 3:00 PM PST", tag: "Upcoming", pills: ["2 h worked", "18.0 mi counted"] },
  /** The My work totals tiles (MyWorkTotals.tsx): worked hours as the headline, then counted miles and the job count. */
  totals: [
    { label: "Last 30 days", hours: "2 h", detail: "18.0 mi counted · 1 job" },
    { label: "Last 90 days", hours: "6 h 30 min", detail: "54.0 mi counted · 3 jobs" },
    { label: "All time", hours: "12 h", detail: "96.0 mi counted · 5 jobs" },
  ],
  ceu: {
    heading: "Renewal cycles",
    cycle: "2026 renewal cycle",
    private: "Private to you. Agencies never see this.",
    meters: [
      { label: "Total", summary: "9 of 20 CEUs", pct: 45 },
      { label: "Ethics", summary: "1 of 2 CEUs", pct: 50 },
      { label: "PPO", summary: "2 of 6 CEUs", pct: 33 },
    ],
  },
  prep: {
    heading: "Prep",
    tabs: ["Job materials", "My glossary"],
    term: { term: "Informed consent", rendering: "PERMISSION + AGREE", pair: "English to ASL", setting: "Medical" },
  },
} as const;
