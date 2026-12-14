# Job reminder hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (the owner's choice: inline, one fresh review at the end).

**Goal:** Bound the hourly reminder scan, use the acceptance time for the last-minute rule, re-check the booking inside the claim, and never send a reminder twice.

**Architecture:** `lib/jobReminder.ts` holds the pure rule, the loader with a SQL pre-filter that can only include extra jobs, and the claim and release statements. The cron route orchestrates.

**Tech Stack:** Next.js route, Drizzle (postgres-js), node:test.

**Spec:** `docs/superpowers/specs/2026-12-14-job-reminder-hardening-design.md`

## Global Constraints

- No migration.
- Never touch production or `terpdesk_demo`.
- The live test only runs with `TERPDESK_LOCAL_PG_ADMIN` set to a localhost URL.
- Logs hold counts only.
- No em dashes in new copy.

## Review Focus

1. A start that JS can read but SQL would throw on (Apr 31, Feb 30) must never fail the whole query.
2. A start with no offset, or a date plus time only, must still be reminded.
3. A cancel committed while the claim waits on the row lock must stop the send.
4. A throw from SES must keep the claim, while an error before the send must release it.
5. A job whose start moved between loading and claiming must not be reminded for the old time.

---

### Task 1: The rule, the pre-filter and the claim (lib)

**Files:**
- Modify: `src/lib/jobReminder.ts`
- Test: `tests/hours/jobReminder.test.ts`, `tests/hours/jobReminderLive.test.ts` (new), `tests/hours/offerWriters.test.ts` (new)

**Interfaces (produces):**
- `ReminderBooking.bookedAt: Date`, replacing `offerCreatedAt`; the loader fills it from `offers.updatedAt`.
- `loadDueReminders(now: Date): Promise<DueReminder[]>`, with the pre-filter and `data - 'source'`.
- `claimReminder(item: DueReminder): Promise<ClaimedJob | null>`, where `ClaimedJob = { title: string; status: string; createdAt: Date; data: unknown }`.
- `releaseReminder(item: DueReminder): Promise<void>`.
- `stillDue(job: ClaimedJob, item: DueReminder, now: Date): boolean`.

Steps:
- [ ] Write the unit tests:
  - accepted 3 h ahead of a 72 h-old offer is skipped;
  - accepted exactly 24 h ahead is due;
  - `stillDue` is false for a cancelled status, a draft, a voided job, a moved start or a start already passed, and true otherwise.
- [ ] Write the guard test: the set of `src` files containing `update(offers)` or `insert(offers)` equals the listed set.
- [ ] Write the live test, run against a throwaway copy:
  - seed a Z time, a `-08:00` time, date plus time only, Apr 31, a malformed value, a past job, a job 30 h out, a moved job, a cancelled one and a withdrawn offer;
  - `loadDueReminders(NOW)` equals `findDueReminders` over all accepted rows;
  - two claims at once give one winner;
  - a claim waiting behind a `FOR UPDATE` cancel gets null;
  - a withdrawn offer's claim gets null;
  - release removes only that key.
- [ ] Run and see RED.
- [ ] Implement.
- [ ] Run and see GREEN.
- [ ] Commit.

### Task 2: The cron route

**Files:**
- Modify: `src/app/api/cron/job-reminders/route.ts`
- Test: `tests/hours/jobReminderCron.test.ts`

Steps:
- [ ] Write the tests:
  - the claim SQL holds `canceled_at` IS NULL and an `EXISTS` on the accepted offer;
  - a returned row that is cancelled, voided or moved means no send, released, "skipped";
  - a send throw keeps the claim and counts "failed";
  - "muted" and "suppressed" release the claim;
  - an error building the email (the name lookup throws hard) releases the claim.
- [ ] Run and see RED.
- [ ] Implement: claim, then `stillDue`, then build, then send. A try around the build releases on error, and a try around the send keeps the claim.
- [ ] Run and see GREEN.
- [ ] Run the full suite and `tsc`.
- [ ] Commit.
