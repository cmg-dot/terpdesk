# Landing page showcase upgrade (Phase 40b): design

Date: 2026-12-07. Branch `feat/landing-showcase` (off `main` at `5a961d1`). Requested by the owner after reviewing the live page against a competitor's. Scope and the four open decisions were confirmed by the owner the same day. Builds on `2026-12-07-marketing-landing-design.md`; everything not changed here (palette lock, claims rules, motion rules, env-var holds) stands.

## Intent

The hero's product picture overlaps itself and shows only the agency side. Make it a clean three-device stage (desktop, tablet, phone) so a prospect sees both sides of terpDESK at a glance, and pair each major workflow further down the page with a drawing of the screen it describes, so the page shows the product instead of only describing it.

## Goals, non-goals, anti-goals

- Goals: no device or card covers another's content; the interpreter's phone experience is visible in the hero; three workflow rows each with a visual; same forest and cream look, same honest claims; first-load JS stays within the 170 kB budget (131 kB today).
- Non-goals: new photography or new screenshots (no re-seed of `terpdesk_demo`, per the owner's hold), a video, a carousel, any new dependency, any change to the demo-URL or video-id handling, any change to pricing/lead-capture rules.
- Anti-goals: an overlap that hides text (the failure being fixed); a statement the product does not do ("instant" dispatch, "HIPAA compliant", "SOC 2", a price, any `$`); a real person, client or organization in a drawing; a screen that shows a field the real screen does not have.

## Constraints

- **Palette.** Only existing tokens. The stage is `--forest-deep` (`#14332D`), not a new colour; `.terp-landing` already re-declares it, so `tests/marketing/palette.test.ts` keeps passing. Any new utility class that Dark Mode re-points gets a reset in `landing.css` (the palette test's scan enforces this).
- **Claims.** Same rule as the page: every statement is in `content.ts` terms (Claims with a source) or is plainly an illustration. New copy is added to `content.ts` so `tests/marketing/content.test.ts` (banned words, no em-dash, no `$`) covers it. The existing "built but not live" convention applies: personal invoices stay `Coming soon`.
- **Server-first.** Device screens and tour visuals are server components (pure markup, no hooks), so they add no JavaScript. The only client code is the parallax wrapper that already exists in spirit (`useScroll`, `useTransform`, `useReducedMotion`, `useWide`). Nothing is hidden in the server HTML; with scripts off the whole stage and every tour row read normally.
- **Illustrations are hidden from screen readers** (`aria-hidden`), with one `figcaption` per figure saying what it is. The caption "Illustration with invented data" stays. Copy next to each visual is real text.
- Files at most about 300 lines (aim 120). No `any`. No em-dashes. Reduced motion: no movement.
- Production env vars `NEXT_PUBLIC_DEMO_URL` and `NEXT_PUBLIC_DEMO_VIDEO_ID` stay unset; nothing here depends on them.

## Approaches considered

- **A (chosen): coded drawings, server-rendered.** The screens are small React/Tailwind drawings with invented data, in a shared sample-data file. Crisp at every size, no image weight, the text can be tested, the page stays honest.
- B: new screenshots from the product. Needs the demo database re-seeded with in-range dates; the owner declined that for now. Heavier images, and they date quickly.
- C: keep the layered-cards composition and only nudge positions. Rejected: overlap is inherent to it, and it still shows no phone.
- Stage style: dark `--forest-deep` stage inside the cream page (chosen) rather than a fully dark hero band, so the headline stays on cream (already contrast-verified) and the devices still get depth.

## The hero stage

```
┌──────────────── stage (forest-deep, rounded) ─────────────────┐
│ [ODHH travel-time rules built in] [PHI scrubbed…] [Auto sign-out…] │  badge row (in flow, not floating)
│                                                                    │
│ ┌ Tablet ┐ ┌────────── Desktop browser ──────────┐ ┌ iPhone ┐       │
│ │ Agency │ │ rail │ Requests & assignments       │ │ New    │       │
│ │calendar│ │ (icon│ Upcoming 4 | Past 12         │ │ offer  │       │
│ │ week   │ │ only)│ rows + assignment pills      │ │ Accept │       │
│ └────────┘ └──────────────────────────────────────┘ │ Miles  │       │
│                                                      └────────┘       │
│ Illustration with invented data.                                   │
└────────────────────────────────────────────────────────────────────┘
```

- **Desktop (centre, about 60% of the stage):** the agency "Requests & assignments" screen, fully visible: Upcoming/Past, four rows with their pills (Booked, 1 of 2 booked, Offer sent, Needs coverage) and interpreter initials. Same data as today's `RequestsPreview`, no clipped badge. Its left edge is an icon-only rail and its right edge an empty gutter.
- **Tablet (left):** the agency calendar in week view, drawn from the real page (`/calendar`: "Agency calendar", Job view, week range label, status filter, appointments with coverage). Invented appointments only. It may overlap the desktop's rail and nothing else.
- **Phone (right):** the interpreter's view: the offer card (`New offer`, `Medical · Virtual`, `Thu, 10:30 AM to 11:30 AM`, `No conflicts with your calendar`, Accept / Decline) above a short mileage log drawn from the real Mileage page (reported miles per job with an approval status; the real status words are copied from that page, not invented). It may overlap the desktop's gutter and nothing else.
- **No-occlusion rule (tested).** Overlaps are allowed only on a device's bezel and on the desktop rail and gutter. A browser test (Playwright, at 1280, 768 and 390) takes every text-bearing element inside each device and fails if its box intersects another device's box. A unit test pins the safe-zone geometry constants.
- **Badges** sit in a row above the devices, inside the stage, never over a screen. They use the existing three statements (`BADGES`).
- **Parallax** (viewport 768 and wider, motion allowed): desktop uses the `back` layer, tablet `main`, phone `badge`; `parallax.ts` is unchanged. Travel stays small enough that the safe zones hold at the extremes (the geometry test uses the maximum offset). Below 768 nothing moves.
- **Responsive.** 1024 and up: three devices as drawn. 768 to 1023: three devices, smaller (the screens scale as a unit). Below 768 (390 checked): the tablet is hidden; the desktop screen is shown at full width with its rail and gutter removed, the phone centred below it, badges wrap above. No horizontal scroll; no text smaller than 10px inside a drawing.
- The old `ProductShowcase` roster screenshot leaves the hero (it moves to the tour, below). The layered `PreviewCards.tsx` is replaced by the screen components.

## The product tour

A new section between the hero and the existing Features block: three rows, copy on one side and a visual on the other, alternating, stacking copy then visual below 768. Each row has an `h3`, a short paragraph and two or three short bullet lines in `content.ts`, and a visual that is `aria-hidden`. Each row reveals once on scroll using the existing `Reveal` (visible without scripts). The tabbed Features grid and the "How it works" connector stay below it unchanged, as the compact "everything else" list.

1. **Request intake and email import.** Visual: a short forwarded-email snippet (invented, no client or patient names) leads to a structured request draft (date, time, setting, format, status Draft) and then to offer chips for chosen interpreters. Copy: a forwarded email becomes a draft; staff review it; then it is offered. Email import uses programmed text-matching rules, not AI (from the Privacy Policy claim). The words "instant" and "automatic dispatch" are not used.
2. **Roster and ODHH rules.** Visual: the real roster screenshot (the existing `showcase-roster.webp`, demo data, names already changed) beside a drawn rule card. The real screen shows search, Email status / Account status / Credentials filters, and per-interpreter name, status chips, contact, Credentials and Manage access; the card and caption may mention only those. The rule card is taken from `src/lib/travelEligibility.ts`: travel time can be requested only on ODHH jobs that are in person or hybrid; virtual jobs and other programs do not offer it. Copy: you approve each interpreter who joins with your agency code; ODHH travel-time rules are built in.
3. **Interpreter mobile and personal work.** Visual: a phone showing the week's jobs, a mileage log, and a personal invoice card for `INV-0001` with a `Coming soon` chip. The invoice card shows job lines with hours and miles and a blank bar where the total would be: no dollar amounts, per the page's no-prices rule. Copy: your offers, calendar and miles in one place; your own jobs, expenses, CEUs and glossary are private to you (the page's existing claim); personal invoices are coming soon.

## Sample data and leak guard

All drawing text comes from one file (`showcaseData.ts`) so it can be read and tested in one place: invented appointments, initials, times, a made-up email snippet. A test scans it and the new components for the page's banned words (HIPAA compliant, zero PHI, SOC 2, `$`, em-dash, "instant"), for the real names the earlier screenshot pass refused (the leak list), and for any email address or phone number that is not the legal-contact one.

## Testing

Unit: safe-zone geometry; `showcaseData` and new `content.ts` strings against the banned words and leak list; each new component renders server-side to static markup with its text present and `aria-hidden` on the drawings; palette test still passes; the invoice preview contains no `$`. Browser (on a production build against `terpdesk_demo`, as for Phase 40): no-occlusion at 1280, 768 and 390; no horizontal scroll at 390; tablet hidden below 768; everything visible with scripts off; reduced motion leaves every layer in place; a signed-in Dark Mode preview (`/?preview=1`) keeps the stage and screens in the light palette; first-load JS read from `next build` against the 170 kB budget; zero third-party requests. Then the whole-branch review by a fresh reviewer, as before.

## Edge cases the design handles

A very long invented title never widens a device (rows truncate as in the product); the stage is clipped, not scrolled, at every width; a signed-in Dark Mode viewer; a reduced-motion viewer; scripts off; a 320px phone (the stack still fits); the demo-URL buttons absent (hero buttons unchanged); the "Needs coverage" row that was clipped is the first thing the no-occlusion test checks.

## Left to the builder

The scaling method for screens at 768 to 1023 (a transform on a fixed-size drawing is acceptable since they are illustrations), exact sizes, the bezel styling, the order of rows within each screen, the exact bullet wording (within the claims rules), and the file split. Expected shape: `DeviceFrame`, three screen components, `ParallaxLayer`, `ProductTour` with three visuals, `showcaseData.ts`.
