# 24-Hour Job Reminder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An hourly cron emails each booked interpreter once, about 24 hours before their agency job starts.

**Architecture:**
- **Rules:** a pure rule, `findDueReminders`, in `src/lib/jobReminder.ts`, with its database loader beside it (the `hoursOverdue.ts` shape).
- **Email:** a builder, `buildJobReminderEmail`, in `src/lib/jobReminderEmail.ts`.
- **Cron:** the route `/api/cron/job-reminders` claims a `jobReminderSent` key, sends through `sendEmail`, and releases unless "sent".
- **Schedule:** `vercel.json` gets `0 * * * *`.

**Tech Stack:** Next.js 14 route handler, Drizzle, node:test with the db harness (`tests/availability/harness.ts`) and module mocks.

**Spec:** `docs/superpowers/specs/2026-12-11-job-reminders-design.md`

**Test command:** `node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test <file>`, written below as `T <file>`.

## Global Constraints

- **No migration.** The marker is `requests.data.jobReminderSent`, keyed `"<interpreterId>:<position>"`.
- **Every send goes through `sendEmail`,** with no bypass of the gate or of silent mode.
- **The email carries no address, client, notes or reference, and no em dash.** Footer, exact: "For your clients' privacy, location and preparation details are never sent by email. Please don't forward this message."
- **Fixed values:**
  - lead time 24 h;
  - the last-minute rule: offer created at least 24 h before the start;
  - `MAX_PER_RUN` 50;
  - `maxDuration` 60;
  - schedule `0 * * * *`.
- **Logs:** counts only.

## Review Focus

1. **A team job:** two positions, two interpreters, two reminders. One interpreter's marker never blocks the other.
2. **A muted interpreter:** the claim is released, and nothing is marked sent.
3. **A job whose times can't be read** (missing or garbled data) is skipped, not thrown.
4. **A job that has already started** gets no reminder, even if it was never reminded.
5. **A cancelled or voided request** gets no reminder.

---

### Task 1: The rule (`src/lib/jobReminder.ts`)

**Produces:**
- `export const REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;`
- `export interface ReminderBooking { offerId: string; requestId: string; interpreterId: string; status: string; offerCreatedAt: Date; requestCreatedAt: Date; data: unknown }`
- `export interface DueReminder { requestId: string; offerId: string; interpreterId: string; position: number; key: string; startsAt: string }`
- `export function findDueReminders(rows: readonly ReminderBooking[], now: Date): DueReminder[]`. It deduplicates by `offerId` and sorts by `startsAt` ascending.
- `export async function loadDueReminders(now?: Date): Promise<DueReminder[]>`. Its query: offers with status accepted, inner-joined to requests, where the request isn't cancelled.

- [ ] **Step 1: Failing tests,** in `tests/hours/jobReminder.test.ts`, at fixed `now` = 2026-12-11T18:00Z. The base job is a single-position request starting 2026-12-12T17:00Z (23 h away), offer created 2026-12-01.
  - **"a job 23 h away is due":** one reminder, key `"<interp>:1"`, `startsAt` "2026-12-12T17:00:00.000Z".
  - **"outside the window":**
    - a job 25 h away isn't due;
    - one that started 1 minute ago isn't due;
    - one starting in 1 minute is due.
  - **"a last-minute booking is skipped":** an offer created 23 h before the start isn't due. One created exactly 24 h before is due.
  - **"already reminded is skipped":** `data.jobReminderSent["<interp>:1"]` is set, so it isn't due.
  - **"cancelled, draft or voided is skipped":** status "cancelled", status "draft", and a voided `data`.
  - **"unreadable times are skipped, not thrown":** `data: {}` and garbled times.
  - **"a team job reminds each position":** two offers on one request with `offerPositions` `{a: 1, b: 2}` give two reminders with keys `x:1` and `y:2`. Position 1 already being reminded doesn't block position 2.
  - **"the same offer twice counts once"** (the join can repeat rows).
- [ ] **Step 2:** `T tests/hours/jobReminder.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement.**
  - Reuse `positionOfOffer`, `isVoidedData` and `resolveRequestTimes` (with `createdAt: requestCreatedAt`), all inside a try block.
  - `startsAt` must be valid, `now < startsAt <= now + LEAD`, and `offerCreatedAt <= startsAt - LEAD`.
- [ ] **Step 4:** `T tests/hours/jobReminder.test.ts`. Expected: PASS.
- [ ] **Step 5:** Commit `feat(reminders): which booked interpreters are due a 24-hour reminder`.

### Task 2: The email (`src/lib/jobReminderEmail.ts`)

**Produces:** `export function buildJobReminderEmail(p: { summary: JobSummary; name: string; jobUrl: string | null }): { subject: string; html: string; text: string }`

- [ ] **Step 1: Failing tests,** in `tests/hours/jobReminderEmail.test.ts`, with a summary built by `summarizeJob` from a request whose data includes an address, client name and notes.
  - **Subject:** `"Job reminder · <shortDate> - terpDESK"`.
  - **HTML and text** both contain the date and time labels and "Open this job in terpDESK" with `jobUrl`.
  - **The exact privacy footer** is in both.
  - **Neither contains** the address, client name, notes or reference, nor an em dash.
  - **With `jobUrl` null,** there's no button, and the sign-in sentence is in both.
  - **The name** gives "Your job is coming up, Sam" when set, and no name otherwise.
- [ ] **Step 2:** Run the test. Expected: FAIL, module not found.
- [ ] **Step 3: Implement** with `buildTerpDeskEmail`, `emailActionCard`, `emailHeroButton`, `emailDetailsTable(summaryRows(s))`, `summaryText`, `interpreterEmailTitle` and `escapeHtml`.
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(reminders): the 24-hour reminder email`.

### Task 3: The cron (`src/app/api/cron/job-reminders/route.ts`)

**Consumes:** `loadDueReminders` and `buildJobReminderEmail`; `sendEmail`, `summarizeJob`, `getInterpreterDisplayName`, `getBaseUrl`, `createJobDetailsToken`, `resolveRequestTimes` and `isCronAuthorized`.

**Behaviour:**
1. Without authorization, answer 401.
2. For each due reminder, until `sent + failed` reaches 50:
   - **Claim** the key with an atomic `UPDATE ... WHERE NOT (data->'jobReminderSent' ? key) RETURNING id`. A failed claim counts as skipped.
   - **Load** the request and the interpreter (`email`, `userId`). If either is missing, release the claim and count it as skipped.
   - **Link:** `/jobs/<offerId>` with a login; otherwise the job-details token URL; otherwise null.
   - **Send** with `sendEmail`. "sent" counts as sent; any other outcome releases the claim and counts as held; a throw releases it and counts as failed.
3. Answer with JSON `{ success, due, sent, held, skipped, failed }`, and log counts only.

- [ ] **Step 1: Failing tests,** in `tests/hours/jobReminderCron.test.ts`.
  - **Setup:** `install()` from the harness; mock `@/lib/timesheetEmail` so `sendEmail` returns a scripted outcome and records its calls; override `db.execute` to answer claim and release SQL and to record their text.
  - **Test cases:**
    - **"unauthorized is 401".**
    - **"sends once":** one due booking, the claim succeeds, `sendEmail` returns "sent". The response says `sent` 1. `sendEmail` got the interpreter's email and a subject starting "Job reminder ·". The claim SQL contains `jobReminderSent`, and no release ran.
    - **"a muted interpreter releases the claim":** `sendEmail` returns "muted". `held` is 1 and a release SQL ran.
    - **"a lost claim does not send":** the claim answers `[]`. `skipped` is 1 and `sendEmail` wasn't called.
    - **"a throw releases and counts failed".**
    - **"link":** with a `userId` the link is `/jobs/<offerId>`. Without one, the text has `/job-details?token=` (`NEXTAUTH_SECRET` is set in the test).
- [ ] **Step 2:** Run the test. Expected: FAIL, module not found.
- [ ] **Step 3: Implement the route** (`dynamic = "force-dynamic"`, `maxDuration = 60`).
- [ ] **Step 4:** Run the test. Expected: PASS.
- [ ] **Step 5:** Commit `feat(reminders): hourly cron that sends each booked interpreter one 24-hour reminder`.

### Task 4: The schedule

- [ ] **Step 1: Failing test,** in `tests/hours/jobReminderCron.test.ts`: `vercel.json` has `{ path: "/api/cron/job-reminders", schedule: "0 * * * *" }`, and the other three crons are unchanged.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Add the entry to `vercel.json`.
- [ ] **Step 4:** Run `npm test`, `npx tsc --noEmit` and `npm run lint`. Expected: all green.
- [ ] **Step 5:** Commit `feat(reminders): run the job reminder cron hourly`.

### After the tasks

- **Email preview check, no server or database:** render the email for a sample job to HTML. Open it in headless Chrome at 1280 and at 390, and check:
  - no horizontal scroll;
  - the button's href;
  - no address or client text;
  - the footer.

  Save screenshots in the scratchpad.
- **Then** a fresh whole-branch review on Opus, one fix pass (each fix test-first), and stop before merging.
