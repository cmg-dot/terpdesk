# Tester feedback UX, Batch 1 (Phase 41b): design

**Date:** 2026-12-13. **Size:** small (five independent fixes, no schema change, no migration). Owner decisions are marked; the rest is my call.

## Why

Interpreter testers and Josie reported five rough edges: the calendar forgets the month, the week grid's day row scrolls away, email landing pages are a dead end, an agency reply keeps nagging after it was read, and there's no quick way to copy a job's logistics.

## What changes

### 1. The calendar remembers its place

- **The address carries the place.** The interpreter calendar keeps the selected day and view in the address, `/interpreter-calendar?date=yyyy-MM-dd&view=month|week|day`, replaced on every move with `history.replaceState`, which adds no history entry and fetches nothing.
- **Coming back.** Opening a job and coming back (browser Back) lands on the same month.
- **Bad values.** A missing or bad `date` or `view` falls back to today and month.
- **"View in calendar"** on the job page opens `?date=<the job's day in its zone>`.
- **The today jump.** The one-time "land on today in the profile's zone" jump (`useInterpreterCalendar.ts:71`) is skipped when the address named a date.

### 2. Frozen header on the week grid

- **One scroll box.** The week grid becomes one box that scrolls both ways, at most `min(800px, 100dvh - 12rem)` tall.
- **Frozen header.** The day row is `sticky top-0 z-30` with a solid background.
- **Frozen hour column.** The hour column is `sticky left-0`, above the job blocks (`z-10` and `z-20`).
- **The corner** is sticky both ways, above everything.
- It sticks inside its own box, so it can't collide with the app header at any width.
- **Job blocks become `<button>`s** (the owner's accessibility ask), with an accessible name of title plus time.

### 3. "Open terpDESK Portal" on email landing pages

- **Where:**
  - `/job-details?token=` (booking, update, notes and agency-reply emails land here);
  - `/timesheet/[token]` (form, success and fallback screens);
  - the magic-link offer receipts from `/api/offers/response`.
- **Target:** `/jobs/<offerId>` when the job is known, otherwise `/jobs`. Signed-out people go through sign-in and come back (middleware `callbackUrl`).
- **Owner: hidden** when the interpreter has no login (`interpreters.user_id` is null) or isn't known, for example on an invalid link.
- **Size:** a full-width button of at least 44px on phones.

### 4. One read rule for an agency reply (bell, banner, toast)

- **Today:** a notice shows in the bell, on the top banner (Home and Jobs, or the staff workspace) and as a pop-up toast. Reading it in the bell, or "Mark all as read", leaves the banner up for 14 days; clicking the toast marks nothing.
- **Rule:** marking read also closes it on the banner (`banner_dismissed_at`), and closing it on the banner marks it read (already true).
- **Toast:** clicking the toast or its X marks it read and closes it everywhere. The toast closing by itself after a few seconds changes nothing.
- **Same tab:** the bell, the banners and the toasts in the tab update at once through one browser event. Other tabs catch up on the next 15-second pulse.
- **Focus:** after a banner is dismissed, focus moves to the next banner's dismiss button, else the previous one, else the page's `h1`.

### 5. "Copy job details" on the signed-in job page

- **Where:** booked jobs only, a "Copy job details" button beside "View in calendar".
- **Owner, included:** date, start and end time with zone, format, setting, the address (venue, room, street) or the meeting link and meeting ID, and the on-site contact.
- **Owner, excluded:** client or patient names, appointment, prep and booking notes, and any reference or SRN.
- **Also left out:** the job title, which is free text and can carry a name, and the meeting passcode, which wasn't on the owner's list.
- **Feedback:** "Copied" is shown and announced through a polite live region. If the clipboard is blocked: "Couldn't copy. The details are on this page."
- **Copy:** no em dashes in the copied text.

## Non-goals

- No toast suppression on pages that also show the banner. The Phase 33 decision to pop up stands; the double shows only for the seconds before the toast closes.
- No change to the agency calendar. Its week view has no time grid.
- No copy button on offers.
- No date in the address for other screens.

## Approaches considered

- **Calendar place:**
  - In the address (picked): survives Back and reload, and matches the agency calendar's `?date`.
  - `sessionStorage`: invisible, and lost across tabs.
- **Read sync:**
  - The server sets both columns, plus a same-tab browser event (picked): no new tables or polling.
  - Merging the banner into the bell: a much bigger UI change.
