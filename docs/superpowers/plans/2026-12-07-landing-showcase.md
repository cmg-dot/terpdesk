# Landing Showcase Upgrade (Phase 40b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the landing hero's overlapping cards with a clean three-device stage (desktop, tablet, phone) on a `--forest-deep` panel, and add a three-row product tour that pairs each workflow with a drawing of its screen.

**Architecture:** All drawings are server components (pure markup) fed from one `showcaseData.ts`, so they add no JavaScript. The only client code is a small `ParallaxLayer` wrapper (the existing `useScroll`/`useTransform`/`useReducedMotion`/`useWide` logic) that wraps each device and receives the server-rendered screen as `children`. Device positions come from one pure geometry module (`showcaseGeometry.ts`) that both the layout and a test use, so "overlap only on safe zones" is checked in numbers and again in the browser.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Tailwind, `framer-motion` 13.4.6 (installed), `next/image`, node test runner with `renderToStaticMarkup`, playwright-core at `scratchpad/pw3`.

**Spec:** `docs/superpowers/specs/2026-12-07-landing-showcase-design.md` (extends `2026-12-07-marketing-landing-design.md`; the earlier plan `2026-12-07-marketing-landing.md` shows the test and browser-run patterns reused here).

## Global Constraints

- Palette: existing tokens only; the stage is `bg-[var(--forest-deep)]` (`#14332D`). No new colour, no new CSS variable. Every utility class a drawing uses that `themes.css` re-points under Dark Mode gets a reset in `src/app/landing.css`.
- Copy rules (tests enforce them over `content.ts` AND `showcaseData.ts`): no "HIPAA compliant", no "SOC 2", no "zero PHI", no `$` or price, no em-dash, no "guarantee", no "instant". Personal invoices stay `Coming soon`.
- Server-first: files under `src/components/marketing/device/` and `src/components/marketing/tour/` have no `"use client"`, no hooks, no `framer-motion` import. Nothing hidden in the server HTML (no inline `opacity:0`).
- Every drawing is `aria-hidden="true"` with invented data only: no real person, client or organization, and no email address or phone number except `LEGAL_CONTACT`. Copy beside each visual is real text. The caption "Illustration with invented data." stays.
- Every UI label a drawing shows must exist in the real app, or be listed in the exemption list with its reason (Task 1). Do not show "Credentials" or any field the real screen lacks.
- Safe zones: devices may overlap only on a bezel, the desktop's icon-only rail (left) and empty gutter (right). Parallax extremes included.
- Breakpoints: tablet hidden below 768px; below 768 the stage is a vertical stack (desktop, then phone), with no horizontal scroll down to 320px. Reduced motion or below 768: nothing moves.
- Files at most about 300 lines (aim 120), no `any`, no new dependency, no em-dash, no change to demo-URL or video-id handling (`NEXT_PUBLIC_DEMO_URL` and `NEXT_PUBLIC_DEMO_VIDEO_ID` stay unset in production). Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Budget: first-load JS for `/` at most 170 kB (131 kB today); no layout shift (stage and images have fixed aspect or explicit size); no third-party request.
- Do not touch the demo database data or re-seed it. Production is never touched.

## Review Focus

- Text hidden at a parallax extreme or at 768px: a drawn row, badge or button covered by a neighbouring device. Pinned in Tasks 2, 4 and 9.
- 390px and 320px: horizontal scroll, the tablet still visible, the phone clipped. Pinned in Tasks 4 and 9.
- Scripts off, and a signed-in Dark Mode viewer at `/?preview=1`: every device and tour row is in the server HTML, and the stage and drawings stay light-palette. The Dark Mode reset scan only reads top-level `marketing/*.tsx` today, so new subfolders could escape it. Pinned in Tasks 3 and 9.
- Claim drift: a drawn label the app does not have (the hero's old "Needs coverage" and "1 of 2 booked" are not the app's words), "instant", a dollar amount, a real-looking name, email or phone in the email snippet. Pinned in Task 1.
- JavaScript budget: a screen or visual accidentally made a client component, or imported into one. Pinned in Tasks 3, 4 and 8.

---

### Task 1: Sample data, tour copy and the grounding tests

**Files:**
- Create: `src/components/marketing/showcaseData.ts`
- Modify: `src/components/marketing/content.ts` (add `TOUR`)
- Test: `tests/marketing/showcaseData.test.ts`; extend `tests/marketing/content.test.ts` only if its string scan needs `TOUR` (it already scans every export)

**Interfaces:**
- Produces from `showcaseData.ts` (all `as const` or typed, no functions):
  - `REQUEST_ROWS: { title: string; meta: string; status: string; tone: "booked" | "partial" | "offered" | "needs"; who: string }[]` (4 rows, the real status words; the hero's old invented ones are replaced)
  - `REQUESTS_SCREEN: { title: string; subtitle: string; action: string; tabs: [string, string] }` (title `Requests & assignments`, action `New request`, tabs `Upcoming`/`Past` with counts)
  - `CALENDAR_SCREEN: { title: string; mode: string; rangeLabel: string; days: string[]; events: { day: number; startHour: number; endHour: number; title: string; tone: "booked" | "partial" | "needs" }[] }` (title `Agency calendar`, mode `Job View`)
  - `OFFER: { kicker: string; title: string; when: string; note: string; accept: string; decline: string }` (kicker `New offer`, title `Medical · Virtual`, when `Thu, 10:30 AM to 11:30 AM`, note `No conflicts with your calendar`)
  - `MILEAGE: { heading: string; rows: { job: string; miles: string; status: string }[] }` (heading and status words copied from the real Mileage page and `MileageOverview`: `Reported for reimbursement`, `Approved by agencies`)
  - `INTAKE: { from: string; subject: string; body: string[]; draft: { label: string; value: string }[]; offeredTo: string[] }` (an invented forwarded email: no client or patient name, no phone, no email address; initials only for interpreters)
  - `ROSTER_RULE: { title: string; yes: string; no: string }` (from `src/lib/travelEligibility.ts`: travel time only on ODHH jobs that are in person or hybrid; virtual jobs and other programs do not offer it)
  - `PHONE_WEEK: { day: string; title: string; meta: string }[]` and `INVOICE_PREVIEW: { number: "INV-0001"; chip: "Coming soon"; lines: { date: string; hours: string; miles: string }[] }` (hours and miles only)
  - `EXEMPT_LABELS: { text: string; reason: string }[]` (exactly one entry to start: `No conflicts with your calendar`, reason: owner-specified copy; the app checks busy-time conflicts at accept and the page already says the calendar is checked)
- Produces from `content.ts`: `TOUR: { id: "intake" | "roster" | "mobile"; title: string; body: string; bullets: string[]; caption: string }[]` (three entries, copy per the spec's tour section: staff review the draft then it is offered; text-matching rules not AI; roster approval and ODHH travel-time rules; personal records private to you; invoices coming soon).

- [ ] **Step 1: Write `tests/marketing/showcaseData.test.ts`.** Tests, by name: "has no banned word" (HIPAA compliant, SOC 2, zero PHI, `$`, em-dash via `String.fromCharCode(0x2014)`, guarantee, instant, over every string in `showcaseData` and `TOUR`); "has no real name from the leak list" (Christy, Ralph, Harborview, Cascadia, Sound Transit, Puget Sound, Olympic, ASL Professionals, McDade, Silva); "has no email address or phone number" (regex for `@` and `\d{3}[ -.)]\d{3}` over all strings); "every drawn label exists in the real app" (for each label in the request statuses, screen titles, tabs, actions, `Job View`, `Reported for reimbursement`, `Approved by agencies`, `Accept`, `Decline`, `Manage access`, `New offer`, `INV-0001`: read all `.ts`/`.tsx` under `src/` except `src/components/marketing/` and assert the text appears, case-insensitively, unless it is in `EXEMPT_LABELS`; and assert `EXEMPT_LABELS.length === 1`); "has an interpreter's initials only, two letters"; "the invoice preview has hours and miles and no amount"; "the ODHH rule matches the code" (the test imports `isTravelTimeEligible` and asserts: an ODHH in-person job is eligible, an ODHH virtual job is not, a non-ODHH in-person job is not, so the drawn rule is true).
- [ ] **Step 2: Run** `npx tsx --test tests/marketing/showcaseData.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `showcaseData.ts` and `TOUR`.** Read the real labels first: `src/app/(dashboard)/requests/page.tsx` (status filters `Needing coverage`, `Pending offers`, `Partially staffed`, `Needs replacement`), the staffing status words the Requests list rows show, `src/components/features/MileageOverview.tsx`, `src/components/calendar/CalendarModeToggle.tsx`, `src/components/calendar/CalendarStatusFilter.tsx`. Use only those words; where a real status word does not exist for a state, pick the nearest real one. Keep all strings plain, short, em-dash free.
- [ ] **Step 4: Run** the new test and `npx tsx --test tests/marketing/content.test.ts`. Expected: PASS (the grounding test failing means a drawn word is not the app's: change the drawing, not the test).
- [ ] **Step 5: Commit** `feat(marketing): showcase sample data and tour copy, with grounding tests`.

### Task 2: Stage geometry and its safe-zone test

**Files:**
- Create: `src/components/marketing/showcaseGeometry.ts`
- Test: `tests/marketing/geometry.test.ts`

**Interfaces:**
- Produces: `interface Box { x: number; y: number; w: number; h: number }` (design space: stage 1000 units wide, `STAGE_H` tall); `STAGE_W = 1000`, `STAGE_H: number`; `DEVICES: Record<"desktop" | "tablet" | "phone", { box: Box; layer: Layer }>` (layers `back`/`main`/`badge` from `parallax.ts`); `DESKTOP_SAFE: { rail: Box; gutter: Box }` (boxes inside the desktop's screen that carry no text); `intersection(a: Box, b: Box): Box | null`; `shifted(box: Box, dy: number): Box`; `worstCaseOverlaps(): { pair: string; box: Box }[]` (every pair intersection with each layer's maximum `parallaxRange` offset, both signs, applied).
- Consumes: `Layer`, `parallaxRange` from `parallax.ts`.

- [ ] **Step 1: Write `tests/marketing/geometry.test.ts`.** Tests: "the tablet and desktop overlap only inside the rail" (every worst-case tablet/desktop intersection lies inside `DESKTOP_SAFE.rail`); "the phone and desktop overlap only inside the gutter"; "the tablet and phone never overlap"; "every device is inside the stage (offsets included)"; "the safe zones are inside the desktop box and not wider than 12% of it".
- [ ] **Step 2: Run** `npx tsx --test tests/marketing/geometry.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `showcaseGeometry.ts`.** Starting layout (tune until the tests pass): desktop `x 190 w 600`, tablet `x 20 w 230` (right edge inside the desktop rail), phone `x 760 w 220` (left edge inside the gutter), tops staggered, phone and tablet shorter than the desktop. Pure, no React.
- [ ] **Step 4: Run** the test. Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): showcase stage geometry with a safe-zone test`.

### Task 3: Device frames and the three screens (server components)

**Files:**
- Create: `src/components/marketing/device/DeviceFrame.tsx`, `device/RequestsScreen.tsx`, `device/CalendarScreen.tsx`, `device/PhoneScreen.tsx`
- Modify: `tests/marketing/palette.test.ts` (the Dark Mode scan reads `src/components/marketing/` recursively, subfolders included); `src/app/landing.css` (resets for any newly used Dark Mode class)
- Test: `tests/marketing/screens.test.ts`

**Interfaces:**
- Produces: `DeviceFrame({ kind: "browser" | "tablet" | "phone"; label: string; children: ReactNode; className?: string }): JSX` (renders `<div data-device={kind} aria-hidden="true">` with a bezel and, for the browser, three dots and an address strip with no URL text); `RequestsScreen()` (desktop: rail of icons, title, tabs, four `REQUEST_ROWS` with pills, no text clipped: rows truncate as in the product); `CalendarScreen()` (tablet: week view from `CALENDAR_SCREEN`); `PhoneScreen()` (phone: `OFFER` card then the `MILEAGE` log). Each marks text-bearing elements with `data-ink` so the browser test can find them. All consume only `showcaseData`.
- Consumes: Task 1 data.

- [ ] **Step 1: Write `tests/marketing/screens.test.ts`** (render each with `renderToStaticMarkup`, as `hero.test.ts` does): "RequestsScreen shows every request row, status and the New request action"; "CalendarScreen shows the title, `Job View` and every event title"; "PhoneScreen shows the offer card, both buttons and the mileage rows"; "every device root is aria-hidden and has a data-device"; "no screen contains a dollar sign or an img"; "no `use client`, `framer-motion` or hook import in `device/` or `tour/` source files" (read the source files; `tour/` may not exist yet, so skip a missing directory and let Tasks 5 and 6 re-run it); "a long title does not widen a row" (the row title element has `truncate`).
- [ ] **Step 2: Extend `tests/marketing/palette.test.ts`:** make `sources` read `.tsx` files recursively under `src/components/marketing/`. Run `npx tsx --test tests/marketing/palette.test.ts`. Expected: still PASS, or FAIL naming a class that needs a reset (add it to `landing.css` in the existing pattern, `:root[data-theme] .terp-landing .<class> {`).
- [ ] **Step 3: Run** `npx tsx --test tests/marketing/screens.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 4: Implement** the four components. Reuse the old `RequestsPreview` and `OfferPreview` markup and tokens as the starting point (`PreviewCards.tsx` is deleted in Task 4). Light screens on a white device body with the `--banner` / `--banner-edge` surfaces; text sizes at least 10px.
- [ ] **Step 5: Run** both tests. Expected: PASS.
- [ ] **Step 6: Commit** `feat(marketing): device frames and the requests, calendar and phone screens`.

### Task 4: The hero stage, parallax wrapper and the hero update

**Files:**
- Create: `src/components/marketing/ParallaxLayer.tsx` (client), `src/components/marketing/ProductShowcase.tsx` (rewritten as a server component)
- Modify: `src/components/marketing/Hero.tsx` only if its markup needs it; `tests/marketing/hero.test.ts` ("the showcase" block); `src/components/marketing/assets.ts` unchanged; delete `src/components/marketing/PreviewCards.tsx`
- Test: `tests/marketing/hero.test.ts`, `tests/marketing/geometry.test.ts` (still green)

**Interfaces:**
- Produces: `ParallaxLayer({ layer: Layer; children: ReactNode; className?: string; style?: CSSProperties }): JSX` (client; `m.div` whose `y` uses `parallaxRange(layer, reduce, wide)` against the nearest stage's scroll progress; the stage passes its ref through a tiny context `StageProgress` exported from this file); `ProductShowcase()` (server; the `--forest-deep` stage, the badge row, three `ParallaxLayer`-wrapped `DeviceFrame`s positioned by percentages computed from `DEVICES`, the `figcaption`, and the caption `Illustration with invented data.`).
- Consumes: Tasks 1 to 3, `BADGES`, `FloatingBadge` (reused for the badges, now in a flex row, not absolute).

- [ ] **Step 1: Rewrite the hero tests first.** In the "showcase" block of `tests/marketing/hero.test.ts`: replace the roster-image test with "has no image in the hero (the stage is drawn)"; keep the badges test but assert they sit inside the stage in a row (a `data-badge-row` element before the first `data-device`) and are aria-hidden; add "has three devices in the server HTML (`data-device="browser"`, `tablet`, `phone`)"; "the tablet is hidden below 768px" (its wrapper has `hidden md:block`); "the stage uses the forest-deep token and no new colour" (contains `var(--forest-deep)`, no `#163024`); "the figure says it is an illustration with invented data"; keep the invented-data and banned-word tests. Run `npx tsx --test tests/marketing/hero.test.ts`. Expected: FAIL.
- [ ] **Step 2: Implement `ParallaxLayer` and `ProductShowcase`.** Wide (768+): absolute percentage boxes from `DEVICES` inside an aspect-ratio stage (`aspect-ratio` set from `STAGE_W`/`STAGE_H`, so no layout shift). Below 768: normal flow, desktop screen full width with the rail and gutter hidden, then the phone centred below; the tablet is `hidden md:block`. Stage `overflow-hidden`, rounded, padded. `ProductShowcase` stays a server component: `ParallaxLayer` is the only `"use client"` file and the screens arrive as `children`.
- [ ] **Step 3: Delete `PreviewCards.tsx`** and confirm nothing imports it (`grep -rn PreviewCards src tests`).
- [ ] **Step 4: Run** `npx tsx --test tests/marketing/hero.test.ts tests/marketing/geometry.test.ts tests/marketing/parallax.test.ts tests/marketing/screens.test.ts` and `npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(marketing): the three-device hero stage`.

### Task 5: The product tour shell and the intake row

**Files:**
- Create: `src/components/marketing/ProductTour.tsx` (server; a `<section id="product" aria-labelledby>` with an `h2` and three alternating rows, each row wrapped in the existing `Reveal`), `src/components/marketing/tour/IntakeVisual.tsx`
- Modify: `src/components/marketing/LandingPage.tsx` (render `<ProductTour />` between `Hero` and `AudienceSections`)
- Test: `tests/marketing/tour.test.ts`; check `tests/marketing/sections.test.ts` and `tests/marketing/page.test.ts` still pass

**Interfaces:**
- Produces: `ProductTour()`; `IntakeVisual()` (forwarded-email snippet, then the structured draft card with a `Draft` status, then offer chips for the `INTAKE.offeredTo` initials); each row element carries `data-tour="intake" | "roster" | "mobile"`. A row's visual slot is a prop-free server component chosen by `TOUR[i].id`.
- Consumes: `TOUR`, `INTAKE`, `Reveal`.

- [ ] **Step 1: Write `tests/marketing/tour.test.ts`:** "draws the tour after the hero and before the features" (order of `id="product"` between the hero's `hero-title` and `id="features"` in the full `LandingPage` markup); "each row has an h3, a paragraph and the bullets from `TOUR`"; "each visual is aria-hidden"; "the tour is fully visible in the server HTML (no `opacity:0`)"; "the intake copy says staff review the draft before it is offered and does not say instant"; "the intake visual shows a draft and offer chips, and the email snippet has no address, phone or name".
- [ ] **Step 2: Run** `npx tsx --test tests/marketing/tour.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the shell and `IntakeVisual`; the shell renders only the rows whose visuals exist so far (intake now; roster and mobile in Task 6). Rows alternate sides at 768 and up and stack (copy, then visual) below.
- [ ] **Step 4: Run** `npx tsx --test tests/marketing/tour.test.ts tests/marketing/sections.test.ts tests/marketing/page.test.ts tests/marketing/screens.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): product tour and the request intake row`.

### Task 6: The roster-and-rules row and the mobile row

**Files:**
- Create: `src/components/marketing/tour/RosterRulesVisual.tsx`, `tour/MobileWorkVisual.tsx`
- Modify: `src/components/marketing/ProductTour.tsx` (render all three), `tests/marketing/tour.test.ts`
- Test: `tests/marketing/tour.test.ts`

**Interfaces:**
- Produces: `RosterRulesVisual()` (the real roster screenshot via `next/image` from `ASSETS.roster`, lazy (no `priority`), with its alt text, beside the drawn ODHH rule card from `ROSTER_RULE`); `MobileWorkVisual()` (a `DeviceFrame kind="phone"` with `PHONE_WEEK`, the `MILEAGE` log, and the `INVOICE_PREVIEW` card: `INV-0001`, a `Coming soon` chip, hours and miles per line, a blank bar for the total).
- Consumes: Tasks 1, 3 and 5.

- [ ] **Step 1: Add tests:** "the roster row shows the real screenshot with alt, size and no priority, beside the rule card"; "the rule card says in person or hybrid ODHH only (the wording of `ROSTER_RULE`)"; "the roster row mentions Credentials only as the real screen shows it (the word appears in the alt text and caption, not on an invented chip)"; "the mobile row shows `INV-0001` and `Coming soon`, no `$`, no digit followed by a decimal money pattern"; "every tour row's visual is aria-hidden except the real screenshot, which has alt text"; "no `use client` in `tour/`" (re-run the Task 3 scan). Run `npx tsx --test tests/marketing/tour.test.ts`. Expected: FAIL.
- [ ] **Step 2: Implement** both visuals and render all three rows.
- [ ] **Step 3: Run** `npx tsx --test tests/marketing/tour.test.ts tests/marketing/screens.test.ts tests/marketing/palette.test.ts tests/marketing/showcaseData.test.ts tests/marketing/content.test.ts`. Expected: PASS (palette may name a class needing a `landing.css` reset: add it).
- [ ] **Step 4: Commit** `feat(marketing): the roster and rules row and the interpreter mobile row`.

### Task 7: Security note, full suite, build budget

**Files:**
- Modify: `security.md` (section 8: one line that the showcase and tour are static drawings of invented data, with no new request, script or stored data)
- Test: the full suite; the build

**Interfaces:** none new.

- [ ] **Step 1: Add the `security.md` line;** keep the existing section 8 intact.
- [ ] **Step 2: Run** `npm test`, `npx tsc --noEmit`, `npm run lint`. Expected: all green (1547 existing plus the new tests); report the exact count.
- [ ] **Step 3: Run `next build`** and read the route table for `/`. Expected: first-load JS about 131 kB, at most 170 kB, and no new client chunk beyond `ParallaxLayer`. If higher than 140 kB, find what became a client module (a screen imported from a client file) before accepting it. Ledger the number.
- [ ] **Step 4: Commit** `docs(security): the showcase drawings`.

### Task 8: Browser verification

**Files:**
- Scratch (outside the repo): `scratchpad/scratch33/check77.mjs`

**Interfaces:** none new.

- [ ] **Step 1: Production build against `terpdesk_demo`** the way Task 11 of the earlier plan did (build env with `NEXT_PUBLIC_DEMO_URL=https://demo.example.test/login`, no video id; start; stop and clean up after). The scratch script loads `playwright-core` from `scratchpad/pw3`.
- [ ] **Step 2: No occlusion** at 1280, 1024, 768 and 390 (and 320 for overflow): for every `[data-ink]` element in each `[data-device]`, assert its bounding box does not intersect any other device's bounding box. Repeat at scroll positions that put the stage at the start, middle and end of its parallax range at 1280 and 768. Assert the "needs coverage" style row (the last request row) is fully inside the desktop screen and not covered.
- [ ] **Step 3: Responsive:** at 390 and 320 no horizontal scroll (`scrollWidth <= clientWidth`) and the tablet is `display: none`; at 768 and 1280 all three devices are visible; the badges row is above the devices and overlaps none.
- [ ] **Step 4: Scripts off** (`javaScriptEnabled: false`): the headline, all three device screens' text, every tour row's heading and copy are in the page text. `curl` the raw HTML: no `opacity:0`.
- [ ] **Step 5: Reduced motion:** no device changes position between two scroll positions; at 1280 with motion allowed the three layers move by different amounts between two scroll positions.
- [ ] **Step 6: Dark Mode preview:** mint a signed-in agency cookie with the Dark theme (the helper from the earlier run) and open `/?preview=1`: the stage's computed background is `rgb(20, 51, 45)`, the device bodies are white and the tour cards are light; no element has a dark computed background other than the stage and the closing band.
- [ ] **Step 7: Network and budget:** every request is same-origin; a screenshot per width (1280, 768, 390) of the hero and of each tour row; first-load JS matches Task 7. Report results; commit nothing.

### Task 9: Whole-branch review and hand-off

- [ ] **Step 1:** Run the review package script for `main..HEAD` and have a fresh reviewer on the most capable model check it against this plan's Review Focus, the spec, `security.md` and `CLAUDE.md`.
- [ ] **Step 2:** Fix Critical and Important findings in ONE pass, each with a test that fails first; ledger the minors.
- [ ] **Step 3:** Stop. Do not merge or push: report the branch head, the test count, the build size, the browser results, and the one exemption (`No conflicts with your calendar`, owner-specified). Merge and push only on the owner's go-ahead.
