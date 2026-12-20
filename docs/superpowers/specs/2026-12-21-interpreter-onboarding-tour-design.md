# Interpreter onboarding tour (design)

**Status:** approved by the owner 2026-12-21. Branch `feat/interpreter-onboarding-tour`. No migration, no new packages.

## Why

A newly invited interpreter should leave their first visit knowing where to find and answer offers, and that their Calendar
needs keeping up to date. Secondary: a subtle, truthful mention of Interpreter Pro, only where Pro is actually on.

## Goals

- A 5-step coach-mark tour on `/interpreter-home` only (no page jumps), the static owl (`OwlLogo`) in a speech-bubble card
  styled like `MascotSpeechBubble`.
- Works at 1280px (sidebar) and 390px (bottom bar), Light and Dark, reduced motion, no sideways scroll, text 4.5:1 or better.

## Non-goals / anti-goals

- No database migration, no tour library, no new dependency.
- No prices anywhere in the tour. No em dashes.
- No Pro nudge when Pro is not switched on, or for anyone already trialing, subscribed, canceling or past due.
- No claim the app cannot back up (interpreters cannot change their own email notifications: Settings shows a read-only list).

## Steps (copy fixed in `src/lib/onboardingTour.ts`)

1. Welcome, centered, no spotlight: "Welcome to terpDESK, {firstName}!" plus `AGENCY_FREE` ("Agency jobs, hours, mileage and
   your profile stay free.").
2. The Your offers card: spot new requests and accept or decline them from Home.
3. The Jobs nav item: booked jobs, submitting hours, the ODHH Verification Form for State jobs; hours reminders stop once the
   hours are in.
4. The Calendar nav item: month, week and day views, blocking unavailable time, gray "Cancelled · billable" jobs.
5. The Settings nav item, "You're all set!": appearance, which agencies may book you, the emails you get, and replaying the tour.
   Plus, only when `getMyProView()` is enforced and its state is `free`: one line naming invoices, a glossary, CEU renewals, a
   calendar feed and open-times links, linking to `/upgrade`.

## Behavior

- Auto-starts on `/interpreter-home` only for a login whose `users.created_at` is on or after `TOUR_RELEASED_AT`
  (2026-12-20 00:00 Pacific, the day it was built; builder's call, so a login made the day it deploys still sees it) and that has
  not seen it. `/interpreter-home?tour=1` starts it any time; the query is then removed
  from the address.
- Seen state: `localStorage` key `terpdesk.tour.v1:<userId>`. Skip, the X, Escape and Done all close and mark it seen. Storage
  errors never break the page (try/catch; unreadable storage counts as not seen).
- A server action (`getTourContext`) answers `{ newLogin, proNudge }` for the signed-in interpreter; anything else, or any read
  error, answers `{ newLogin: false, proNudge: false }`.
- Targets carry `data-tour` markers; the sidebar and bottom bar both carry one, and the tour uses whichever is visible.
  A missing or hidden target falls back to a centered card.
- `/interpreter-settings` gets a "Take a quick tour" row linking to `/interpreter-home?tour=1`.

## Approaches considered

- **Custom on framer-motion (chosen):** matches theme tokens and dark mode, no new package.
- driver.js / react-joyride: a new dependency with its own CSS to fight the themes.

## Left to the builder

Spotlight drawing, card placement, focus handling (focus the card's primary button per step, return focus on close).
