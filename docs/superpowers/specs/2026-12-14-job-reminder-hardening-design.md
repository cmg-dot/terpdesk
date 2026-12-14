# 24-hour job reminder hardening: design

**Date:** 2026-12-14. **Size:** small. No migration. Owner decisions (2026-12-14) are marked; everything else is my call.

## Why

The hourly reminder cron (`/api/cron/job-reminders`, shipped as 30ee441) has four known gaps from its first build:
- every run reads every booked job ever;
- the last-minute rule reads when the offer was sent, not when it was accepted;
- nothing re-checks a cancellation between loading the list and sending;
- a send that failed in an unclear way is retried, so it can go out twice.

## Goals

1. **Window (owner):** a SQL pre-filter that can only include extra jobs, never drop one. The exact JS rule (`findDueReminders`) still decides.
   - SQL reads a start only from the first filled-in field among `data.customStartsAt` and `data.startsAt`, the same order `resolveRequestTimes` uses. It does so only when that value is a complete ISO time with `Z` or an offset, and a day from 01 to 28.
   - Anything else counts as unknown and the job is kept. That includes 29 to 31 (Postgres throws on Apr 31 where JS rolls it over), no offset, malformed values and non-strings.
   - Kept: an unknown start, or one in (now − 1 h, now + 25 h]. `now` comes from the app.
   - The loader drops the stored state email from the data it reads (`data - 'source'`).
2. **Last-minute rule (owner):** the booked time is `offers.updated_at`.
   - Every accept path sets it at acceptance. Direct assignment, import and verification insert the offer as accepted.
   - Every later write moves the offer away from accepted.
   - A guard test lists every file allowed to write `offers`, so a new writer fails the test and gets a look.
3. **Re-check inside the claim (owner):** the atomic `UPDATE ... RETURNING` claim succeeds only if the following hold:
   - the request has `canceled_at IS NULL`;
   - the offer is still `accepted` for that interpreter on that request;
   - the marker differs from the start.

   It returns the fresh row, and a pure check runs on it:
   - the status is not cancelled or a draft;
   - the job is not voided;
   - the start equals the one being reminded for, and is still ahead.

   If the check fails, the claim is released and the reminder is skipped. This replaces the separate re-read. No lock is held across the SES call.
4. **Sending once (owner):** the marker stays in `requests.data.jobReminderSent`.
   - A throw from `sendEmail` keeps the claim: a rare missed reminder, never a second one.
   - "muted" and "suppressed" results release the claim.
   - Any error before the send releases it: loading the name, building the email, making the link.

## Non-goals

- No migration.
- No `accepted_at` column and no ledger table.
- No run-level advisory lock: the atomic claim already stops overlapping runs.
- No change to the email or the schedule.

## Approaches considered

- **Pre-filter vs full scan:** the pre-filter was picked. The full scan is correct but grows forever and loads every stored email.
- **`updated_at` vs a new `accepted_at` column:** `updated_at` was picked, since it needs no production migration. The cost is an implicit rule, held by the guard test.
- **Keep vs release the claim on an SES error:** keep was picked. A duplicate is worse than a rare miss, and the confirmation email already went out at booking.
- **Marker in `requests.data` vs a ledger table:** `requests.data` was picked. The busy writers on booked jobs lock the row or update one key in place, and staff edits are refused while booked.

## Left to the builder (my calls)

- The pure re-check lives in `lib/jobReminder.ts`.
- The claim and release SQL also move there, so the live Postgres test runs the real statements.
- `ReminderBooking.offerCreatedAt` is renamed `bookedAt`.
- The live test runs only with `TERPDESK_LOCAL_PG_ADMIN` set to a localhost admin URL, on a throwaway copy of `terpdesk_shots`, which it drops afterwards.

## Not covered

- A cancel that commits after the claim but before SES returns. That window is well under a second, and the cancellation email follows.

## Review (fresh Opus review of the whole branch, 2026-12-14)

Fixed in one pass, each test-first:
- **A send that throws stops the run.** The claim is still kept (the owner's rule), but an SES outage (credentials, a paused account) now burns at most one reminder per run instead of every due one.
- **Year 0000 is unknown to SQL.** The regex requires a year from 1000 and uses `[0-9]`, not `\d`. Before this, one such row failed every run.
- **The offer is read again after the claim.** The claim's EXISTS reads the statement's own snapshot, so a give-back committed while the claim waited on the row lock went unseen. If the offer is no longer accepted, the claim is given back.
- **A release only removes its own start.** It no longer deletes another run's marker for a newer start, for example after a duplicate cron delivery while the job moved.
- **State-email jobs are bounded too.** SQL also reads `data.schedule.startsAt`, but only when no earlier field in `resolveRequestTimes`' order is filled in.

Deferred minors:
- `removeBooking` and `updateOfferStatus` read `requests.data` without a lock and write the whole object back. A reminder claimed for another position on the same job in that gap of a few milliseconds loses its marker and is sent again an hour later.
- `directAssignment`, `verificationAssignment` and `jobImport` leave `updated_at` to the database default. It is UTC only if the database session's zone is UTC; `created_at` already worked this way.
- `data - 'source'` would throw if a row's `data` were a JSON scalar. The column is NOT NULL and always an object.
- The guard test's regex misses `update(schema.offers)`, a `sql` template on `${offers}`, and new write sites added inside an already-listed file.
- In CI the SQL runs only in the live test, which is skipped there.

Not a gap after all: `updateOfferStatus(id, "accepted")` goes through `respondToOffer`, which requires the offer to be pending.
