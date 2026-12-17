# Batch 2: Restore a cancelled job (Josie's item 7)

**Status:** approved by the owner 2026-12-17. No migration.

## What it does
- A cancelled request (not a void or a return) shows "Restore job" under the cancellation banner on `/requests/[id]`, with one
  confirmation. Agency staff only (`app/actions/restoreJob.ts`).
- Under the request's row lock (`lib/restoreJob.ts`):
  - the bookings the cancellation closed come back (offer `accepted`) for interpreters who are still free: on the active roster, with no
    other booking or busy time in the window (`hasScheduleConflict`, this job excluded);
  - a position whose interpreter is no longer free comes back open: its slot and the older per-position fields name nobody, and the
    offer stays cancelled;
  - open offers the cancellation withdrew stay withdrawn;
  - the status is worked out from the staffing that is left (`statusAfterWithdraw`), `canceledAt`, the reason and the client-requested
    flag are cleared, `data.cancellation` is removed, and `data.restorations` keeps a history line (when, which cancellation, counts).
- Each interpreter booked again gets a "Job restored" in-app notice and email (`lifecycleAlerts.ts`, the standard notice layout: named by
  its date, no reference, SRN, place, client or notes). One without a login gets the secure job-details link.
- Every restore writes an audit row (`job_restored`, ids and counts only), a shared activity line and an agency-only detail line.

## Which bookings
- New cancellations save `cancellation.bookedOfferIds` (`lib/cancelJob.ts`).
- Older ones: the offers cancelled within 2 seconds of the cancellation's `recordedAt` (one transaction time), else of the job's
  `canceled_at` when there is no record. One per position (the latest).

## Builder's calls
- A job that has already ended can't be restored. A job in progress can.
- A booking brought back is booked again at the restore time (`offers.updated_at` = now). The original booked time was already
  overwritten by the cancellation. `restoreJob.ts` is added to the reviewed list of files that write `offers`.
- Interpreters whose position reopens get no new message: they were already told about the cancellation.
