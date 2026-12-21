# Billable cancelled jobs: ODHH fields and staff override (finish)

Date: 2026-12-21. Follows Option B core (f46c828). Josie answered the open questions from her `AssignmentReport.aspx` screenshots.

## Intent

An interpreter whose State job was cancelled at short notice must report it on the ODHH Verification Form. Until now the cancelled page
withheld everything but the title and date, so they had to ask the agency for the rest. Staff also had no way to correct the
automatic verdict from the job itself (only Billing > Invoicing, which is switched off in production).

## What changes

1. **ODHH fields (interpreter, billable cancelled State job only).** `fetchInterpreterOffers` adds `odhhReport`
   (`lib/odhhCancellationReport.ts`): the Service Request ID, the place (worded as the staff page words it, `requestWhere`: facility,
   street address, building, floor and room in person; "Virtual" and the platform when virtual) and "Cancelled by". The cancelled page lists them as "For the ODHH Verification Form" with the date and
   scheduled times from the job's own schedule, above the form button. The place comes from the existing "offer" allowlist
   (`interpreterJobView(data, "offer")`), so the meeting link, passcode, client, contact, parking and notes cannot appear. Not billable,
   voided, returned or non-State jobs get `null`.
2. **Cancelled by.** The record only knows staff's "Client requested cancellation" tick (also set when staff confirm a requester's
   emailed cancel), so the only value shown is **Client**. Otherwise the page says "Not recorded. Ask the agency." It never guesses
   DSHS/State Employee or Service/Medical Provider.
3. **Staff switch (cancelled job page).** `CancelledBillingSwitch` sits under the internal reason: a Billable / Not billable pill, a
   line saying "Automatic: 1 business day of notice, so billable." or "Set by staff. The notice rule alone says ...", and a three-way
   switch (Automatic, Billable, Not billable). Actions in `actions/cancelledJobBilling.ts`: agency only, works with Billing off,
   writes `requests.billing_status` through `lib/cancellationOverride.ts` (shared with the Billing page's override), audits with ids
   only, adds an agency-only activity line, and refreshes the staff and interpreter pages. A choice that is already saved writes nothing.
4. **Restore clears the choice.** "Restore job" now drops a `cancelled_billable` / `cancelled_not_billable` override, so a later
   cancellation of the same job is judged afresh.

## Approaches considered

- *Cancelled by:* map the State notice to "DSHS/State Employee" and the requester email to "Service/Medical Provider". Rejected: who
  actually cancelled is not in either record, and a wrong answer on a State form is worse than "ask the agency". A "Cancelled by"
  picker in the Cancel dialog would make all three exact; left as a follow-up.
- *Override:* reuse `setCancellationBilling` as it is. Rejected: it requires the Billing module, which is off in production.

## Unchanged

The Google/Apple calendar feed, "Previously booked", emails, and what a not-billable cancelled job shows. Flipping the switch does not
send a new notice; the interpreter's page, Home and calendar follow it, and the ODHH reminders already read `billing_status`.
