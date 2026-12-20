# Billable cancelled jobs: the core of Option B

**Why:** Kimberly Page's job was cancelled with less than 2 business days of notice, over a weekend, so it was billable. But it vanished from her calendar, and the alert told her "No action is needed." That alert text is hard-coded. Separately, the billable verdict is only worked out when `NEXT_PUBLIC_BILLING_ENABLED` is on, and it is still off in production.

**Goal:** interpreters can see and bill a billable cancellation without the Billing module being switched on.

**Non-goals (waiting for Josie):**
- which client details a cancelled State job shows;
- a staff billable override on the cancelled job page;
- the subscribed Google/Apple calendar feed.

**Anti-goals:**
- a voided or returned job is ever called billable;
- an email carries an SRN, an address, a client or notes;
- any change to agency billing.

## Decided (owner, 2026-12-20)
1. **The verdict is always worked out.** The rule is less than 2 business days of notice, Mon-Fri 8-5 Pacific, WA holidays excluded; `requests.billing_status` wins over it. Voided and returned jobs never get a verdict.
2. **Interpreter calendar** (terpDESK only, in month, week and day):
   - a billable cancelled booking stays, drawn gray with "Cancelled · billable" and clickable. The job page shows the ODHH form link (State) or the cancellation form (non-State);
   - a non-billable one stays off the calendar.
3. **Cancellation alert:**
   - billable: says so, and asks for the ODHH Verification Form (State) or the cancellation form (non-State);
   - not billable: keeps "No action is needed."
4. **Both reminder crons** (`lib/hoursOverdue.ts`, `api/cron/odhh-reminders`) cover billable cancelled bookings until the form is filed:
   - non-State: the cancellation form is on the job;
   - State: hours marked received, or the state's report matched (a timesheet, or the reports on the job or in the Inbox).
   The in-app "Hours overdue" banner reads the same list.
5. **Polish:** the Requests list card's gray setting and SRN lines reach at least 4.5:1 in Light.

## Approach
- **One pure verdict:** `interpreterCancellationVerdict` (lib/interpreterCancellation.ts), `closedJobKind` must be "cancelled", then `cancellationOf`. It is used by:
  - the interpreter job list (`getInterpreterOffers`);
  - the cancellation form gate (`findBillableCancelledBooking`, now without the billing switch);
  - the alert (`afterCancel`);
  - both crons.
- **Rules:** loaded by `loadCancellationRules`, moved to `lib/cancellationRules.ts` so `cancelJob` can use it without a circular import. It falls back to the standard rules when billing tables are missing.
- **Calendar:** `bookedAppointments` keeps `cancelled` jobs whose verdict is billable and marks them `cancelledBillable`. The views draw those gray and never "Live now".
- **Alert:** two new interpreter events, `booking_cancelled_billable` and `booking_cancelled_billable_state`, with their own copy. In the app they show as the same "booking cancelled" notice.
- **Crons:** read `accepted` and `cancelled` bookings, then keep live ones plus billable cancelled ones (`markBillableCancelled`). Their emails get a cancellation variant.

## Left to the builder (my calls)
- **Exact wording:** no em dashes, no SRN in emails.
- **Gray styling:** reuses the gray already used for busy time, with a dashed border.
- **Older bookings:** an `accepted` booking left on a cancelled job counts as cancelled, as the job list already treats it.
- **Roster-only interpreters** (no login) on a billable non-State cancellation are told the agency will contact them, since the form needs a login.
