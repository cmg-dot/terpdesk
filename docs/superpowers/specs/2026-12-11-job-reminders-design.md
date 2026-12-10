# 24-hour job reminder (Phase 41): design

**Date:** 2026-12-11. **Size:** small (one cron, one email, one rule module; no migration). Owner decisions are marked; everything else is my call.

## Why

Interpreters get an offer and a booking confirmation, but nothing on the day before the job. Josie asked why a tester received no reminder: none exists. A reminder about a day ahead cuts no-shows and late arrivals.

## What it does

An hourly cron emails each booked interpreter once, about 24 hours before their job starts.

### Who gets one

Each accepted offer (`offers.status = 'accepted'`, which includes staff direct assignments) on a request that is:

- not cancelled (`requests.canceled_at` is null; status has no "cancel" or "draft"; not voided);
- starting within the next 24 hours, `now < startsAt <= now + 24h`, using the start that `resolveRequestTimes` gives;
- not already reminded for this interpreter and position;
- for an offer created at least 24 hours before the start (owner). A later booking just got its booking confirmation, which does the same job.

### Timing (owner: Vercel Pro, hourly)

- The schedule is `0 * * * *`, so a reminder lands 23 to 24 hours before the start.
- A failed or skipped run is caught by the next one, an hour later.
- Overlapping windows can't send twice, because of the marker below.

### Sending only once

- **The marker** is `requests.data.jobReminderSent`, keyed `"<interpreterId>:<position>"` with the time it was claimed, so each person on a team job gets their own reminder.
- **Claim first:** the key is written atomically before the send, as `hoursOverdueReminded` does. Overlapping runs can't both send.
- **Release unless "sent":** the claim is removed when `sendEmail` returns "muted" or "suppressed" or throws. A muted interpreter who is switched on before the job still gets it.
- **Run limits:** at most 50 sends per run, `maxDuration` 60 seconds.

### Safety

- **Every send goes through `sendEmail`.** So `EMAIL_SILENT_MODE`, the per-interpreter switch (approved, active and `email_notifications_enabled` on `agency_interpreters`), placeholder addresses and `EMAIL_ALLOWLIST` all apply unchanged. While the roster switch is on only for the testers, only they receive it.
- **Logs** hold counts only: no names, addresses or job details.

### The email (owner: no location)

- **Subject:** "Job reminder · Tue, Nov 18 - terpDESK" (`interpreterEmailTitle`).
- **Body:**
  - The heading reads "Your job is coming up", with the interpreter's first name when known.
  - The restricted summary follows: assignment, date, time, format, setting, role and program (`summaryRows`).
  - The button "Open this job in terpDESK" goes to `/jobs/<offerId>` when the interpreter has a login. Otherwise it goes to the private job-details page, with a token like the booking confirmation's. With no token (no auth secret), the email says "Sign in to terpDESK to see the location, appointment notes and prep materials."
- **Footer, exact:** "For your clients' privacy, location and preparation details are never sent by email. Please don't forward this message."
- **Never in the email:** address, client, notes or reference. No em dashes.

## Non-goals

- No SMS, no per-interpreter timing choice, no reminders for personal (My work) jobs, and no staff copy.
- No migration: the marker lives in `requests.data`.

## Approaches considered

- **Hourly, "starts within 24 h" (picked; owner on Pro):** reminders arrive 23 to 24 hours ahead whatever the time of day.
- **Daily evening run:** works on Hobby, but the reminder comes anywhere from 7 to 31 hours ahead, and jobs booked after the run are missed.

## Left to the builder

The intro wording, beyond "a reminder that you are booked for <date>, <time>".
