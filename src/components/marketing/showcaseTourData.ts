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
    actual: "1 hr 12 min",
    difference: "+12 min",
    mileage: "18.0 mi",
    signed: "Signed",
    status: "Awaiting review",
  },
  actions: { approve: "Approve service record", correction: "Request a correction" },
  footnote: "Approval confirms the service record only; it is not a payment.",
  billing: { label: "Billing preparation", chip: "Coming soon" },
} as const;
