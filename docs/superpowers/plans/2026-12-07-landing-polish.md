# Landing Polish (Phase 40c) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the hero phone a faithful iPhone drawing of the real interpreter Home, make the hero tablet a readable Day-view calendar, and grow the "See how the work moves" tour from three rows to five, every drawing grounded in a real screen.

**Architecture:** Unchanged from the showcase: server-rendered drawings fed from data files, one client wrapper (`ParallaxLayer.tsx`) for parallax, positions from `showcaseGeometry.ts`. New: the overlapped layout starts at `xl` (1280px) and stacks below; the phone is drawn in "design pixels" (1em equals one pixel of a 340px-wide real phone, scaled by its frame's width) so real Tailwind sizes carry over; the phone's bottom bar and the desktop rail import the app's own pure nav data, so they can not drift.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Tailwind, `framer-motion` 13.4.6 (installed), `next/image`, node test runner with `renderToStaticMarkup`, playwright-core at `scratchpad/pw3`.

**Spec:** `docs/superpowers/specs/2026-12-07-landing-polish-design.md` (extends `2026-12-07-landing-showcase-design.md`; the earlier plan `2026-12-07-landing-showcase.md` shows the test and browser-run patterns reused here).

## Global Constraints

- Palette: existing tokens only (phone bezel `--ink`, stage `--forest-deep`, no new colour or variable). Any utility class a drawing uses that `themes.css` re-points under Dark Mode gets a reset in `src/app/landing.css`; `tests/marketing/palette.test.ts` scans `device/` and `tour/` recursively.
- Copy rules (tests enforce over `content.ts`, `showcaseData.ts`, `showcaseTourData.ts`): no "HIPAA compliant", "SOC 2", "zero PHI", `$` or price, em-dash, "guarantee", "instant", "public link", "straight onto". Billing preparation and personal invoices carry `Coming soon` (`status: "soon"` in `content.ts` is the single switch). No "Invoiced" chip anywhere (invoicing is not live on production).
- Honest wording: website requests = "your website's request form", "arrives as a draft for staff review"; open times = a read-only link the interpreter controls, never presented as feeding the agency board.
- Server-first: files under `device/` and `tour/` have no `"use client"`, no hooks, no `framer-motion`. Importing the app's pure nav data (`INTERPRETER_BOTTOM_NAV`, `AGENCY_NAV`) is allowed only if those modules stay free of client directives and the build's first-load JS for `/` stays at most 170 kB (129 kB today).
- Drawings are `aria-hidden` with invented data only (the interpreter name and organizations are fictional; no real name, email or phone). The one real image is the demo roster screenshot.
- Every drawn UI label is a string literal in the real app (the strict grounding test); the exemption list is empty and a test asserts it.
- Text floors at the narrowest overlapped stage (a 1280px window): body text at least 10px in every drawing; in the phone only, the real app's own 10px labels (bottom bar, badges) at least 8px.
- Layout: three overlapped devices and parallax from 1280px; from 768 to 1279px the desktop is full width with the tablet and phone below it at real size; below 768px the tablet is hidden and the phone sits under the desktop. No horizontal scroll down to 320px; reduced motion and below 1280px nothing moves.
- Files at most about 300 lines (aim 120), no `any`, no new dependency, no em-dash. Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Production and `terpdesk_demo` data are not touched; `NEXT_PUBLIC_DEMO_URL` and `NEXT_PUBLIC_DEMO_VIDEO_ID` stay unset.

## Review Focus

- A drawn label or structure the real app does not have: the phone's bottom bar differing from `INTERPRETER_BOTTOM_NAV`, "No conflicts with your calendar" returning, a status or button word invented. Pinned in Tasks 1, 3 and 4.
- Overlap or clipping at the 1279/1280px boundary (stacked vs overlapped), the tall phone clipped by the stage, the phone at 320px, the tablet Day cards cut mid-word. Pinned in Tasks 2, 5 and 10.
- Overstated claims: "public link", "straight onto", open times implied to feed the board, billing or invoices shown as live, an "Invoiced" chip. Pinned in Tasks 6 to 8.
- Text floors and Dark Mode: body text under 10px at 1280, phone labels under 8px, a new Dark-Mode-re-pointed class (`bg-gray-50`, `border-gray-200`, `text-gray-500` and friends) without a `landing.css` reset. Pinned in Tasks 2, 3, 4 and 9.
- JavaScript budget and server boundary: importing `interpreterNav.ts` or `agencyNav.ts` pulling client code or a large module into `/`. Pinned in Tasks 3, 4 and 9.

---

### Task 1: Hero data, the real offer card strings, and the empty exemption list

**Files:**
- Modify: `src/components/marketing/showcaseData.ts`, `tests/marketing/showcaseData.test.ts`
- Test: `tests/marketing/showcaseData.test.ts`

**Interfaces:**
- Produces (replacing `OFFER`, `PHONE_WEEK`, `MILEAGE` use in the hero, and `CALENDAR_SCREEN`; `MILEAGE` stays, it is reused by Task 8):
  - `PHONE_HOME: { name: string; role: "Interpreter"; heading: "Your offers"; countText: string; offer: { title: string; dateLine: string; placePrimary: string; placeSecondary: string; tag: "Solo"; respondBy: string; footnote: "Pending offers do not reserve time."; actions: ["Ask a question", "Decline", "Review", "Accept"] }; nextHeading: "Upcoming bookings" }` (`title` is the text after `Offer received:`; `dateLine` follows the real `jobDateLine` format, for example `THU, MAR 5 · 10:30 AM - 11:30 AM PST`; `placePrimary` and `placeSecondary` follow `jobPlaceLines`; `name` fictional)
  - `CALENDAR_DAY: { title: "Agency calendar"; mode: string; otherMode: string; views: ["Month", "Week", "Day"]; activeView: "Day"; dateLine: string; cards: { title: string; time: string; organization: string; status: string }[] }` (3 or 4 cards; `status` the real pill words such as `Fully staffed`; `organization` fictional; nothing duplicating a job that is "Offer awaiting response" on the Requests board as booked)
  - `EXEMPT_LABELS: { text: string; reason: string }[]` is now `[]`.
- Consumes: the real components' strings (read `src/components/interpreter/HomeOfferCard.tsx`, `OfferSummaryLines.tsx`, `OfferTags.tsx`, `src/lib/interpreterJobDate.ts`, `src/lib/jobPlaceLines.ts`, `src/components/calendar/CalendarDayCard.tsx`, `CalendarViewToggle.tsx`, `CalendarModeToggle.tsx`, `CalendarNav.tsx`).

- [ ] **Step 1: Update `tests/marketing/showcaseData.test.ts` first.** Change: the exact-label list to the new fields (offer actions, `Offer received` fragment, `Respond by` fragment, `Pending offers do not reserve time.`, `Your offers`, `Upcoming bookings`, `Solo`, calendar `Agency calendar`, `Job View`, `Interpreter View`, the three view names, card status words); "has exactly one exemption" becomes "has no exemption" (`EXEMPT_LABELS.length === 0`) and the "can fail" test now uses a literal that is certainly absent (`"No conflicts with your calendar"` must not be in the data at all and not in the app's strings); the consistency tests ("agree with each other") are rewritten for the new data (the offered job's day has no booked card on the phone or calendar; the Requests row for the offered job is `Offer awaiting response`); add "dateLine matches the real format" (a regex for `EEE, MMM d · h:mm a - h:mm a ZZZ` upper-cased day).
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/showcaseData.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the data** (signatures above; invent nothing the real screens do not have).
- [ ] **Step 4: Run** the test and `npx tsc --noEmit`. Expected: tests PASS; type errors only in components still using the removed exports (fixed in Tasks 3 and 4; keep the old exports until then so the tree compiles, then remove them in those tasks).
- [ ] **Step 5: Commit** `feat(marketing): real offer card and day-calendar sample data; no exemptions`.

### Task 2: Stage geometry for 1280px and the text floors

**Files:**
- Modify: `src/components/marketing/showcaseGeometry.ts`, `tests/marketing/geometry.test.ts`, `tests/marketing/screens.test.ts` (the text floor test)
- Test: both

**Interfaces:**
- Produces: `DEVICES` rebalanced (indicative: tablet 300×340, desktop 460×400, phone 300×570 with aspect about 1.9; rail and gutter each at most 12% of the desktop; `STAGE_H` about 660), `STAGE_AREA_AT_1280 = 1048` (the narrowest overlapped stage: a 1280px window less a 15px scrollbar, the hero's 48px padding, capped at the 1160px container, less the stage's 64px padding), `PHONE_DESIGN_W = 340`, `PHONE_BORDER = 7`.
- Consumes: `parallaxRange` from `parallax.ts`.

- [ ] **Step 1: Update the tests first.** `geometry.test.ts`: same safe-zone tests with the new boxes (tablet overlaps the desktop only inside the rail, phone only inside the gutter, tablet and phone never touch, everything inside the stage at every parallax extreme, safe zones at most 12% of the desktop each); add "the phone's aspect is between 1.8 and 2.2". `screens.test.ts`: replace the 1024px floor test with a 1280px one reading `STAGE_AREA_AT_1280`: desktop and tablet screens' smallest `text-[Xem]` times their base size is at least 9.95px; for the phone, the base is `(DEVICES.phone.box.w * STAGE_AREA_AT_1280 / 1000 - 2 * PHONE_BORDER) / PHONE_DESIGN_W` and its smallest design-pixel text is at least 8px while its smallest body text (sizes of 12 and above) is at least 10px.
- [ ] **Step 2: Run** both tests. Expected: FAIL.
- [ ] **Step 3: Implement** the geometry constants (tune the box numbers until the safe-zone tests pass; keep every box inside the stage with the largest parallax offset).
- [ ] **Step 4: Run** both. Expected: geometry PASS; the floor test may stay red until Tasks 3 and 4 supply the screens (note it in the ledger).
- [ ] **Step 5: Commit** `feat(marketing): stage geometry for the 1280px three-device layout`.

### Task 3: The authentic iPhone frame and the real Home screen

**Files:**
- Modify: `src/components/marketing/device/DeviceFrame.tsx` (phone bezel), `src/components/marketing/device/PhoneScreen.tsx` → replaced by `device/PhoneHomeScreen.tsx`
- Delete: `device/PhoneScreen.tsx` after the swap
- Test: `tests/marketing/screens.test.ts`, `tests/marketing/phone.test.ts`

**Interfaces:**
- Produces: `PhoneFrame` behaviour inside `DeviceFrame` (`kind="phone"`): a `--ink` bezel, a Dynamic Island, a status bar (time, signal, battery as decorative icons), a home indicator; `PhoneHomeScreen()` drawn in design pixels (`style="--fs: calc(100cqw/340 ...)"` so 1em is one design pixel; classes use the real Tailwind values as the same number of em, for example the real `p-4` is `p-[16em]`, `text-[13px]` is `text-[13em]`); the phone frame is a size container at every width, not only `xl`.
- Consumes: `PHONE_HOME` (Task 1), `INTERPRETER_BOTTOM_NAV` from `@/components/interpreter/interpreterNav` (labels, icons, `exact`), the real header and card markup read from `src/app/(interpreter)/layout.tsx`, `HomeOfferCard.tsx`, `OfferSummaryLines.tsx`, `OfferTags.tsx`.

- [ ] **Step 1: Write `tests/marketing/phone.test.ts`.** "the bottom bar is exactly `INTERPRETER_BOTTOM_NAV`" (same labels in the same order, Home the active item); "shows the real sticky header (name · Interpreter, a bell, a menu icon)"; "the offer card has Offer received, the date line, the place lines, Solo, Respond by with the footnote, and the four buttons in the real order"; "has the dark bezel, the Dynamic Island, the status bar and the home indicator" (marker attributes `data-phone-part`); "has no `No conflicts with your calendar`"; "is aria-hidden and server markup".
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/phone.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the frame and the screen; remove `PHONE_HOME`'s unused old exports and `PhoneScreen.tsx` once nothing imports them; extend `screens.test.ts` to the new component names.
- [ ] **Step 4: Run** `node --import tsx --test tests/marketing/phone.test.ts tests/marketing/screens.test.ts tests/marketing/palette.test.ts` and `npx tsc --noEmit`. Expected: PASS (palette may name a class needing a `landing.css` reset: add it).
- [ ] **Step 5: Commit** `feat(marketing): an authentic iPhone frame and the real interpreter Home`.

### Task 4: The Day-view tablet and the real rail icons

**Files:**
- Create: `src/components/marketing/device/CalendarDayScreen.tsx`
- Modify: `device/RequestsScreen.tsx` (rail from `AGENCY_NAV`), `tests/marketing/screens.test.ts`
- Delete: `device/CalendarScreen.tsx` after the swap

**Interfaces:**
- Produces: `CalendarDayScreen()` (title, Job View / Interpreter View, Month / Week / Day with Day active, the date line, and the `CALENDAR_DAY.cards` as real Day cards: title, time range, `Organization: …`, status pill; every title fully readable, wrapping allowed, no `truncate` on the title; drawn in `em` with `screenScale("tablet")`).
- Consumes: `CALENDAR_DAY` (Task 1), `AGENCY_NAV` from `@/components/agency/agencyNav` (icons only, first four items).

- [ ] **Step 1: Write the tests:** CalendarDayScreen shows every card's title, time, `Organization: …` and status; shows the three view names with Day active; no title element carries `truncate`; the rail renders the icons of the first four `AGENCY_NAV` items (count of svg in the rail); the old `CalendarScreen` is gone. Run: FAIL.
- [ ] **Step 2: Implement,** swap the imports in `ProductShowcase.tsx`, delete `CalendarScreen.tsx`, remove the remaining unused old exports.
- [ ] **Step 3: Run** `node --import tsx --test "tests/marketing/*.test.ts"` and `npx tsc --noEmit`. Expected: PASS including the Task 2 floor test.
- [ ] **Step 4: Commit** `feat(marketing): the real Day view on the tablet and the real nav icons`.

### Task 5: The 1280px stage and the stacked layout

**Files:**
- Modify: `src/components/marketing/ProductShowcase.tsx`, `ParallaxLayer.tsx` (`useWide(1280)`), `DeviceFrame.tsx` (`lg:` to `xl:` for the container and `SCREEN_ROOT`), `device/*.tsx` (`lg:` to `xl:`), `tests/marketing/hero.test.ts`
- Test: `tests/marketing/hero.test.ts`

**Interfaces:** `WIDE` classes use `xl:`; tablet slot `hidden md:block`; the phone slot width is `w-full max-w-[354px]` when stacked (a real-size phone, scaled down in a narrow container) and the `--w` percentage from `xl`.

- [ ] **Step 1: Update `hero.test.ts` first:** slots use `xl:absolute` and not `lg:absolute`; the tablet slot is `hidden … md:block`; the desktop slot has no fixed height; the phone slot has `max-w-[354px]`. Run: FAIL.
- [ ] **Step 2: Implement** the breakpoint change and the stacked layout (desktop full width, then tablet and phone side by side from `md`, wrapping when narrow; below `md` the phone alone under the desktop).
- [ ] **Step 3: Run** `node --import tsx --test "tests/marketing/*.test.ts"` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(marketing): overlapped three-device stage from 1280px, stacked below`.

### Task 6: Five tour rows, the roster callout, and the hours review row

**Files:**
- Create: `src/components/marketing/showcaseTourData.ts`, `src/components/marketing/tour/HoursReviewVisual.tsx`
- Modify: `src/components/marketing/content.ts` (`TOUR` to five entries and `TourRow["id"]` to `"intake" | "roster" | "hours" | "website" | "standalone"`), `ProductTour.tsx`, `tour/RosterRulesVisual.tsx` (a `Credentials: NIC Advanced` callout), `tests/marketing/tour.test.ts`, `tests/marketing/showcaseData.test.ts`

**Interfaces:**
- Produces from `showcaseTourData.ts` (all plain data, grounded by the same literal test): `HOURS_ROW: { reference: string; interpreter: string; date: string; scheduled: string; actual: string; difference: string; status: "Awaiting review"; approve: "Approve service record"; footnote: string; billing: { label: "Billing preparation"; chip: "Coming soon" } }`; `WEBSITE_ROW`, `OPEN_TIMES`, `STANDALONE` (Tasks 7 and 8 fill these; define the types now); `ROSTER_CALLOUT: "Credentials: NIC Advanced"`.
- Consumes: the real hours row (`src/components/features/hours-review/RecordSummaryRow.tsx`, `RecordStatusBadge.tsx`, `ReviewActions.tsx`, `RecordDetails.tsx`, `src/lib/hoursReviewSummary.ts`) and the `/timesheet/[token]` page title.

- [ ] **Step 1: Update the tests first.** `tour.test.ts`: five rows in the order intake, roster, hours, website, standalone; each row has an h3, paragraph and bullets as real text; the hours row shows Scheduled, Actual, the difference, `Awaiting review`, `Approve service record`, the "approval is not a payment" footnote, and a `Billing preparation` chip with `Coming soon`; the roster row mentions `Credentials: NIC Advanced` (alt text matches the screenshot, the callout is drawn text); the copy has no "Invoiced"; READY lists include the new rows as their visuals land. `showcaseData.test.ts`: the new data in the leak, banned-word and strict grounding tests. Run: FAIL.
- [ ] **Step 2: Implement** the data types, the `TOUR` copy for all five rows (copy follows the design's honest-wording rules; rows 4 and 5 may render copy only until their visuals land), `HoursReviewVisual`, the roster callout, and the shell change to five rows.
- [ ] **Step 3: Run** `node --import tsx --test "tests/marketing/*.test.ts"` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(marketing): five-row tour, the roster callout and the hours review row`.

### Task 7: Website requests and open times

**Files:**
- Create: `src/components/marketing/tour/WebsiteOpenTimesVisual.tsx`
- Modify: `src/components/marketing/showcaseTourData.ts`, `ProductTour.tsx`, `tests/marketing/tour.test.ts`

**Interfaces:**
- Produces: `WEBSITE_ROW: { heading: "Website requests"; note: "Guest requests awaiting agency review. No interpreter is confirmed until staff create and staff the appointment."; card: { organization: string; when: string; chips: string[]; status: "Needs review"; button: string } }` (chips from the real set, for example `Repeats`, `Team of two suggested`); `OPEN_TIMES: { name: string; heading: string; expires: string; days: { date: string; range: string }[] }` (the real `Open times · {zone} (abbr)` and `This link expires …` shapes; the name is fictional); `WebsiteOpenTimesVisual()` drawing both side by side (stacked on a phone).
- Consumes: `WebsiteRequestCard.tsx`, `WebsiteStatusChip.tsx`, `src/lib/websiteRequests.ts` (labels), `src/components/share/OpenTimesView.tsx`.

- [ ] **Step 1: Add tests:** the row shows the real board heading and note, one card with its chips and `Needs review`, and the open-times page with its heading line and expiry; copy contains "request form" and "draft" and "staff review", and does NOT contain "public link", "straight onto", "automatically appears", or any sentence joining open times to the agency board (assert the open-times bullet does not mention requests or the board); the drawing is aria-hidden. Run: FAIL.
- [ ] **Step 2: Implement** the visual and wire it into the shell.
- [ ] **Step 3: Run** `node --import tsx --test "tests/marketing/*.test.ts"` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(marketing): website requests and open times row`.

### Task 8: The standalone interpreter workspace

**Files:**
- Create: `src/components/marketing/tour/StandaloneVisual.tsx`
- Delete: `tour/MobileWorkVisual.tsx`
- Modify: `showcaseTourData.ts`, `ProductTour.tsx`, `tests/marketing/tour.test.ts`

**Interfaces:**
- Produces: `STANDALONE: { workHeading: "My work"; tabs: ["Jobs", "Expenses"]; job: { title: string; date: string; tag: "Upcoming" }; mileage: typeof MILEAGE; ceu: { heading: "Renewal cycles"; cycle: string; meters: { label: "Total" | "Ethics" | "PPO"; earned: string; target: string; pct: number }[]; private: "Private to you. Agencies never see this." }; prep: { heading: "Prep"; tabs: ["Job materials", "My glossary"]; term: { term: string; rendering: string; pair: string; setting: string } }; invoice: typeof INVOICE_PREVIEW }`; `StandaloneVisual()` (My work Jobs/Expenses with a personal job row, Mileage totals, a CEU renewal card with its meters, a Prep glossary card, and the `INV-0001` card with `Coming soon`, hours and miles only, no amount). Copy says it works with no agency and that personal records are private (sourced wording: jobs, expenses, CEUs and glossary).
- Consumes: `PersonalJobRow.tsx`, `ProgressMeter.tsx`, `CycleCard.tsx`, `CeuPrivateBanner.tsx`, `GlossaryCard.tsx` and its `pairLabel`, `PrepTabs.tsx`, `MileageOverview.tsx`, `MyWorkTabs.tsx`.

- [ ] **Step 1: Add tests:** the row shows `My work`, the Jobs and Expenses tabs, a personal job with `Upcoming`, the two mileage labels, `Renewal cycles` with `Total`, `Ethics`, `PPO` and the private line, `Job materials` and `My glossary`, a glossary term with its rendering and pair pill, and `INV-0001` with `Coming soon`; no `$`, no "Invoiced", no amount; copy contains "without an agency" and "jobs, expenses, CEUs and glossary"; `MobileWorkVisual` is gone; aria-hidden. Run: FAIL.
- [ ] **Step 2: Implement** the visual, wire it as row 5, delete the old visual.
- [ ] **Step 3: Run** `node --import tsx --test "tests/marketing/*.test.ts"` and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 4: Commit** `feat(marketing): the standalone interpreter workspace row`.

### Task 9: Security note, full suite, build budget

**Files:**
- Modify: `security.md` (section 8: the drawings now include real-shaped screens with invented data; still no new request, script, third party or stored data; the nav data imports are pure)
- Test: full suite and build

- [ ] **Step 1: Update the `security.md` line;** keep the rest of section 8.
- [ ] **Step 2: Run** `npm test`, `npx tsc --noEmit`, `npm run lint`. Expected: all green (1611 existing plus the new tests); report the exact count.
- [ ] **Step 3: Run `next build`** against `terpdesk_demo` (the earlier `prod75.mjs build` helper with `NEXT_PUBLIC_DEMO_URL=https://demo.example.test/login`, never the default `.env`) and read the route table. Expected: first-load JS for `/` at most 170 kB and about 129 kB. If higher than 140 kB, find which import pulled client code in (`interpreterNav.ts` or `agencyNav.ts`) and copy only the data the drawing needs into `showcaseData.ts` with a test asserting it equals the app's.
- [ ] **Step 4: Commit** `docs(security): landing polish drawings`.

### Task 10: Browser verification

**Files:**
- Scratch (outside the repo): `scratchpad/scratch33/check79.mjs` (copy `check78.mjs` and adapt)

- [ ] **Step 1: Run the production build and server on `terpdesk_demo`** with `prod75.mjs` (build and start), then run `check79.mjs` at **1920, 1280, 1279, 1100, 1024, 768, 390 and 320 px**.
- [ ] **Step 2: Overlapped layout (1280 and 1920):** no text covered by a device above it and no text meeting text, at the start, middle and end of the parallax; the layers move by different amounts; the phone and tablet fit inside the stage; the phone's computed text sizes are at least 8px and its body text at least 10px; desktop and tablet text at least 10px.
- [ ] **Step 3: Stacked layout (1279 down to 320):** no horizontal scroll; at 1279, 1100, 1024 and 768 the desktop is full width and the tablet and phone are both visible and do not overlap; below 768 the tablet is hidden and the phone sits below the desktop; the phone is real size (354px frame) wherever it fits and scales down only in a narrower container; no Day card title is cut mid-word (compare each title element's `scrollWidth` to `clientWidth`).
- [ ] **Step 4: Tour:** five rows visible and revealed, no overflow, the roster image loaded, every drawing fits its panel at every width.
- [ ] **Step 5: Scripts off, reduced motion, Dark Mode preview** (a signed-in Dark Mode session at `/?preview=1`: stage forest-deep, device bodies and tour panels light, no `.bg-white` element dark), same-origin network, and a screenshot per width of the hero stage and each tour row, which I read myself. Report results; commit nothing.

### Task 11: Whole-branch review and hand-off

- [ ] **Step 1:** Run the review package script for `main..HEAD` and have a fresh reviewer on the most capable model check it against this plan's Review Focus, the spec, `security.md` and `CLAUDE.md`.
- [ ] **Step 2:** Fix Critical and Important findings in ONE pass, each with a test that fails first; ledger the minors.
- [ ] **Step 3:** Stop. Do not merge or push: report the branch head, the test count, the build size, the browser results, any deviation I ruled on, and the deferred minors. Merge and push only on the owner's go-ahead.
