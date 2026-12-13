# Tester feedback UX (Batch 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Five tester fixes: the calendar remembers its month, a frozen week header, a portal link on email landing pages, one read rule for notices, and copying a job's details.

**Architecture:** Each fix has a pure rule in `src/lib/` tested with `node:test`, and thin wiring in the existing components. No schema change.

**Tech Stack:** Next.js 14.2 App Router, React 18, Tailwind, Drizzle, `node:test` with `renderToStaticMarkup` and the db harness `tests/availability/harness.ts`.

**Spec:** `docs/superpowers/specs/2026-12-13-tester-feedback-ux-design.md`

## Global Constraints

- **Unit test command:** `node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test <file>`. `npm test` runs all.
- **Gates:** `npx tsc --noEmit` and `npm run lint` clean.
- **Code rules:** no `any` in new code, and files of at most 300 lines (new code goes in new files, never into `jobs/[id]/page.tsx` beyond the wiring).
- **Copy:** no em dashes in new copy. Button text exactly "Open terpDESK Portal", "Copy job details" and "Copied".
- **Tap targets:** at least 44px on phones for new buttons.
- **Off limits:** production and the `terpdesk_demo` database, Stripe env vars, the landing page copy, `NEXT_PUBLIC_DEMO_*`.

## Review Focus

1. **Bad addresses:** `?date=2027-13-45`, `?view=year` and a missing date must fall back to today and month, never crash or show "Invalid Date".
2. **A booked job with no start time:** "View in calendar" has no date, and the copy reads "Date to be confirmed".
3. **"Mark all as read"** must close every banner in the tab, including staff banners.
4. **A shadow interpreter on `/job-details` or a receipt:** no portal button, and no lookup error breaks the page. A failed lookup hides the button.
5. **Hybrid job** (virtual with an address): the copy holds both the meeting and the address, and never the passcode or client name.

---

### Task 1: The calendar remembers its place

**Files:**
- Create `src/lib/interpreterCalendarAddress.ts`.
- Modify `src/hooks/useCalendarNavigation.ts`, `src/hooks/useInterpreterCalendar.ts`, `src/app/(interpreter)/interpreter-calendar/page.tsx`, and `src/app/(interpreter)/jobs/[id]/page.tsx:1353`.
- Test: `tests/calendar/interpreterCalendarAddress.test.ts`.

**Interfaces (Produces):**
- `INTERPRETER_CALENDAR_PATH = "/interpreter-calendar"`
- `readCalendarAddress(get: (name: string) => string | null): { dateKey: string | null; view: CalendarView | null }`: valid via `parseDateKey` and the three views only.
- `calendarAddress(dateKey: string, view: CalendarView): string`: `/interpreter-calendar?date=…&view=…`.
- `jobCalendarHref(startsAt: string | null | undefined, zone: string | null | undefined): string`: `?date=<day in getIanaZone(zone)>`, or the bare path when the start is unreadable.
- `useCalendarNavigation({ today, initialView?, initialDate? })`: `initialDate` is used when it is a valid key.

- [ ] **Step 1:** Write failing tests:
  - reads `date=2027-01-15&view=week`;
  - rejects `2027-13-45`, `""` and `view=year` (null);
  - `calendarAddress("2027-01-15","month")` equals `/interpreter-calendar?date=2027-01-15&view=month`;
  - `jobCalendarHref("2027-01-16T07:30:00Z","America/Los_Angeles")` gives `date=2027-01-15`;
  - `jobCalendarHref(undefined, …)` and `jobCalendarHref("garbage", …)` give the bare path.
- [ ] **Step 2:** Run. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement the lib. Add `initialDate` to `useCalendarNavigation`'s initial state.
- [ ] **Step 4:** `useInterpreterCalendar({ initialDate, initialView })`:
  - `landedOnToday` starts `true` when `initialDate` is set;
  - pass both to the navigation hook.
- [ ] **Step 5:** The page:
  - wrap it in `<Suspense>` as the agency page does;
  - read `useSearchParams` into `readCalendarAddress`;
  - add a `useEffect` on `[nav.dateKey, nav.view]` that calls `window.history.replaceState(null, "", calendarAddress(...))`.
- [ ] **Step 6:** The job page's "View in calendar" uses `jobCalendarHref(job.startsAt, job.details?.timeZone || job.timeZone)`.
- [ ] **Step 7:** Run the test. Expected: PASS. Run tsc. Commit `feat(calendar): the interpreter calendar keeps its month and view in the address`.

### Task 2: Week grid frozen header and keyboard job blocks

**Files:**
- Modify `src/components/calendar/interpreter/CalendarWeekView.tsx`.
- Test: `tests/calendar/interpreterWeekView.test.ts`.

**Interfaces:** the props are unchanged.

- [ ] **Step 1:** Write failing `renderToStaticMarkup` tests with one booked appointment:
  - a single element carries `data-week-scroll` with `overflow-auto`;
  - the day header row (`data-week-header`) has `sticky`, `top-0`, `z-30` and a `bg-` class;
  - the hour column (`data-week-hours`) has `sticky` and `left-0`;
  - the appointment renders as `<button type="button"` with an `aria-label` containing its title and time;
  - no element has `overflow-y-auto` with `h-[800px]` (the old nested scroller).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Restructure:
  - **Outer card:** `overflow-hidden`.
  - **Scroll box:** `data-week-scroll` with `overflow-auto max-h-[min(800px,calc(100dvh-12rem))]`.
  - **Inner:** `min-w-[800px]` holding the header grid (`sticky top-0 z-30 bg-white`; the corner cell `sticky left-0 z-40 bg-[#FAFAFA]`) and a body grid of 1440px in normal flow.
  - **Hour column:** `sticky left-0 z-[25] bg-[#FAFAFA]`.
  - **Job blocks:** `<button type="button">` with `text-left`, keeping every class and the `stopPropagation` click.
- [ ] **Step 4:** Run. Expected: PASS. Commit `feat(calendar): week grid keeps its day row and hours in view; job blocks are buttons`.

### Task 3: "Open terpDESK Portal" on email landing pages

**Files:**
- Create `src/lib/portalLink.ts` and `src/components/public/PortalButton.tsx`.
- Modify:
  - `src/lib/jobDetailsAccess.ts` (add `offerId: string | null` to the ok branch);
  - `src/app/job-details/page.tsx`;
  - `src/lib/timesheets.ts` (add `interpreterId` to `TimesheetAppointment` and to the recent-submission result);
  - `src/app/timesheet/[token]/page.tsx`;
  - `src/lib/offerReceiptCard.ts` and `src/lib/offerResponseShell.ts` (optional `portalHref`);
  - `src/app/api/offers/response/route.ts`.
- Test: `tests/email/portalLink.test.ts`.

**Interfaces (Produces):**
- `PORTAL_LABEL = "Open terpDESK Portal"`
- `portalPath(offerId: string | null): string`: `/jobs/<id>` or `/jobs`.
- `portalHrefFor(interpreterId: string | null | undefined, offerId: string | null): Promise<string | null>`:
  - one select of `interpreters.userId`;
  - null when there's no id, no login, or the read throws (logged).
- `ShellParams.portalHref?: string` and `HtmlCardParams.portalHref?: string`: render `<a class="btn btn-secondary" href>` after the body, escaped.
- `PortalButton({ href }: { href: string | null })`: null renders nothing.

- [ ] **Step 1:** Write failing tests using the harness:
  - `portalHrefFor` returns `/jobs/o-1` for a row with `userId`;
  - it returns null for `userId: null`, for an undefined interpreter (no select made) and when the read throws;
  - `portalPath(null)` is `/jobs`;
  - `renderOfferShell({ …, portalHref: "/jobs/o-1" })` HTML contains `href="/jobs/o-1"` and the label;
  - without `portalHref`, no label;
  - `PortalButton` static markup has `min-h-[44px]` and the label, and is empty for null.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the lib, the shell, the card and the button.
- [ ] **Step 4:** Wire the pages:
  - `job-details`: `portalHrefFor(access.interpreterId, access.offerId)`, button under the title.
  - `timesheet`: the `Shell` takes an optional `portalHref` rendered below the card body. Form and success screens use `portalHrefFor(interpreterId, null)`.
  - **Response route:** after the payload is verified, `const portal = (offerId: string | null) => portalHrefFor(interpreterId, offerId)`.
    - "accepted" and "already booked" get the booked offer's id.
    - "declined" and the expired branches after the payload get `null`, which goes to `/jobs`.
    - Invalid-token branches get none.
- [ ] **Step 5:** Run the test, tsc, and the existing receipt tests (`tests/intake/draftAndReceipts.test.ts`). Expected: PASS. Commit `feat(email): Open terpDESK Portal on job-details, timesheet and offer receipt pages`.

### Task 4: One read rule for bell, banner and toast; focus after dismiss

**Files:**
- Create `src/lib/noticeSync.ts`.
- Modify:
  - `src/app/actions/notificationActions.ts` (`markNotificationRead`, `markAllNotificationsRead`);
  - `src/components/NotificationBell.tsx`;
  - `src/components/interpreter/ScheduleBanners.tsx`;
  - `src/components/agency/AgencyBanners.tsx`;
  - `src/components/ui/AlertToasts.tsx`.
- Test: `tests/notifications/noticeSync.test.ts`.

**Interfaces (Produces):**
- `NOTICES_CLOSED_EVENT = "terpdesk:notices-closed"`
- `type ClosedNotices = readonly string[] | "all"`
- `announceNoticesClosed(ids: ClosedNotices, target?: EventTarget): void`
- `onNoticesClosed(listener: (ids: ClosedNotices) => void, target?: EventTarget): () => void`
- `withoutClosed<T extends { id: string }>(items: readonly T[], closed: ClosedNotices): T[]`
- `focusTargetAfterDismiss(ids: readonly string[], removedId: string): string | null`: the next id, else the previous, else null.

- [ ] **Step 1:** Write failing tests:
  - **The server actions, through the harness** (interpreter session): `markNotificationRead(uuid)` and `markAllNotificationsRead()` each record an update whose `set` has `isRead: true` and a `bannerDismissedAt` key.
  - **The helpers:** `withoutClosed` with ids and with `"all"`; `focusTargetAfterDismiss` returns next, previous, then null; announce and listen round-trip on a plain `EventTarget`; the unsubscribe stops delivery.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement:
  - **The actions:** set `bannerDismissedAt: sql\`coalesce(${notifications.bannerDismissedAt}, now())\``.
  - **The bell:** announces on click (`[id]`) and on mark-all (`"all"`), and on hearing a close marks those read locally.
  - **The banners:** announce on dismiss and drop closed items when they hear one. Dismiss moves focus with `focusTargetAfterDismiss`, by `data-dismiss-id`, else the page's `main h1` (given `tabIndex=-1` on the fly).
  - **The toasts:** open and X call `markNotificationRead(id)`, announce, and close; on hearing a close, they close those toasts. The timer still only closes.
- [ ] **Step 4:** Run. Expected: PASS. Commit `fix(notifications): reading a notice anywhere closes it on the bell, banner and pop-up; focus moves after dismiss`.

### Task 5: Copy job details

**Files:**
- Create `src/lib/jobCopyText.ts` and `src/components/interpreter/CopyJobDetailsButton.tsx`.
- Modify `src/app/(interpreter)/jobs/[id]/page.tsx` (header actions, booked only).
- Test: `tests/interpreter/jobCopyText.test.ts`.

**Interfaces (Produces):**
- `CopyableJob { startsAt?: string | null; endsAt?: string | null; timeZone?: string | null; isVirtual: boolean; format?: string; setting?: string; platform?: string | null; meetingLink?: string | null; meetingId?: string | null; location: string; onsite?: Record<string, string> }`
- `jobCopyText(job: CopyableJob): string` gives lines, each only when there's a value:
  - `Date: Fri, Jan 15, 2027`
  - `Time: 9:00 AM - 10:30 AM PST`
  - `Format: In person`
  - `Setting: Medical`
  - `Platform: Zoom`
  - `Meeting link: …`
  - `Meeting ID: …`
  - `Address: <placeName(onsite)>, <address>` (or `location` when no onsite fields)
  - `On-site contact: <contact> (<method>)`

  When the start is unreadable, the date line is `Date: Date to be confirmed` and there's no time line.
- `CopyJobDetailsButton({ text }: { text: string })`: shows "Copy job details", then "Copied". `<span role="status" aria-live="polite" className="sr-only">` carries "Job details copied" or the failure text. `min-h-[44px] sm:min-h-0`.

- [ ] **Step 1:** Write failing tests with a booked in-person job and a hybrid job. Each has `clientName`, `prepNotes`, `offerNotes`, `passcode`, `data.intake.odhhSrn`, a reference and a title. Check:
  - **in person:** the expected lines, in order;
  - **hybrid:** both the meeting and the address;
  - **secrets:** none of the private values, the title or the passcode appear;
  - **no start:** "Date to be confirmed";
  - **no em dash.**

  Static-markup test for the button: the label and a polite `role="status"`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Wire the button in the job page header when `job.status === 'booked'`, passing `jobCopyText({...})` from `job` with `timeZone: job.details?.timeZone || job.timeZone`.
- [ ] **Step 4:** Run the test, tsc and lint. Expected: PASS. Commit `feat(jobs): Copy job details on a booked job, logistics only`.

### Task 6: Browser pass (1280 and 390)

Throwaway copy `terpdesk_tfux_e2e` from `terpdesk_shots`, `next dev` with an isolated env (the scratchpad `polish-server.mts` pattern), and headless Chrome. Drop the database and stop the server afterwards.

**Checks:**
- **Calendar:** Jan 2027 → job → Back still shows January 2027 with `?date=` in the address. "View in calendar" opens the job's month.
- **Week grid:** scrolled to 11 PM, the header still shows; at 390 a sideways scroll keeps the hours; no page-level horizontal scroll. Tab reaches a job block, and Enter opens it.
- **Portal button:** shows on `/job-details?token=` for a login interpreter and is absent for a shadow one; its height is at least 44 at 390.
- **Notices:** a notice read in the bell closes the banner without reload. Dismissing a banner focuses the next one.
- **Copy:** "Copied" shows, and the clipboard text matches the copy rules.
