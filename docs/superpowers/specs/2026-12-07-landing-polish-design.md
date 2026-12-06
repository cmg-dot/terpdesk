# Landing page polish (Phase 40c): an authentic phone, a readable calendar, and a five-row tour: design

Date: 2026-12-07. Branch `feat/landing-polish` (off `main` at `4640c2e`). Requested by the owner after inspecting the live page; scope and four decisions confirmed the same day. Builds on `2026-12-07-landing-showcase-design.md` and `2026-12-07-marketing-landing-design.md`; everything not changed here (palette lock, claims rules, motion rules, server-first drawings, env-var holds) stands.

## Intent

Two things on the live page misrepresent or under-serve the product. The hero phone is an invented composite that does not match the real interpreter app, and the hero tablet's five-column calendar cuts every title mid-word. Separately, the "See how the work moves" tour shows only three workflows, and prospects should see more of what the system does, including that an interpreter can use terpDESK with no agency at all. Make the hero devices faithful and readable, and grow the tour to five rows, each grounded in a real screen.

## Goals, non-goals, anti-goals

- Goals: the hero phone shows the real interpreter Home with a real offer card, real header and real bottom navigation inside an authentic dark iPhone frame; the tablet shows a readable calendar with no mid-word truncation; the tour has five rows, each a drawing of a real screen; every drawn label is a string the real app uses; the 3-device stage keeps its no-occlusion guarantee; first-load JS stays within 170 kB (129 kB today).
- Non-goals: new screenshots or a demo re-seed (still held), any change to the demo-URL or video-id handling, a carousel or video, a new dependency, importing real app components into marketing (client code, server actions, bundle cost).
- Anti-goals: a screen or label that does not exist in the app (the earlier "No conflicts with your calendar" line is dropped); a claim that overstates how a feature works (below); any real name, client or contact; anything that implies billing preparation or personal invoices are live.

## Constraints

- All of the earlier landing design's constraints: existing palette tokens only (the phone bezel is `--ink`, the stage `--forest-deep`; any Dark Mode class gets a `landing.css` reset), banned words (`$`, prices, "HIPAA compliant", "SOC 2", "instant", em-dash, guarantee), drawings are server components with `aria-hidden` and invented data, files at most about 300 lines, no `any`, no new dependency.
- **Text size (amended).** Body text in every drawing is at least 10px at the narrowest overlapped width. In the phone only, the real app's own 10px labels (bottom-bar items, badges) may render no smaller than 8px, because a faithful phone is a scaled copy of a real screen. Tested in numbers and in the browser.
- **Honest wording.** Website requests: the agency's own website form makes a server-to-server call with an API key and the request is saved as a draft for staff review; say "your website's request form", say "arrives as a draft for staff review", never "public link" or "straight onto the board". Open times: a read-only link the interpreter controls; never present it as feeding the agency board. Billing preparation and personal invoices carry `Coming soon` until migration 0013 and 0022 are live on production (`status: "soon"` in `content.ts` stays the single switch).
- Production and the demo database are not touched; `NEXT_PUBLIC_DEMO_URL` and `NEXT_PUBLIC_DEMO_VIDEO_ID` stay unset.

## Approaches considered

- **A (chosen): faithful drawings built from the real app's strings and shared data.** Server markup in `em`, with the phone drawn in "design pixels" (one em equals one pixel of a 340px-wide real phone, scaled by the frame's width), so real Tailwind sizes carry over. Pure data that the app already exports (`INTERPRETER_BOTTOM_NAV`, and the agency nav for the desktop rail) is imported directly, so navigation can not drift. A test grounds every other label in the app's string literals.
- B: import the real components (`HomeOfferCard` and others). Perfect fidelity, but they are client components with server actions and hooks: a large bundle and a coupling between the marketing page and app internals. Rejected.
- C: new screenshots. Needs a re-seed the owner has held; dates quickly. Rejected for now.
- Phone content: Home scrolled to the offers (chosen) over the top of Home, so the sticky header, a complete offer card and the five-item bar are all visible.
- Tablet: the agency calendar's Day view (chosen) over a 2 to 3 day week, because the real Day card (title, time range, "Organization: …", status pill) reads fully and is a real screen.

## Hero stage

- **Layout.** From **1280px** the three devices overlap as today (desktop centre, tablet left, phone right, parallax on). From 768 to 1279px the desktop is full width and the tablet and phone sit side by side below it at real size; below 768px the tablet is hidden and the phone sits under the desktop. This moves the overlap breakpoint from 1024px (owner decision). Devices are rebalanced in design units (indicative, tuned under the geometry test): tablet about 300 wide, desktop about 460, phone about 300, with the safe rail and gutter at most 12% of the desktop each. `showcaseGeometry.ts` stays the single source, with a new constant for the narrowest overlapped stage (a 1280px window).
- **Phone.** An authentic frame: sleek dark bezel (`--ink`), a Dynamic Island, a status bar (time, signal, battery), a home indicator at the bottom. Inside, the real Home scrolled to "Your offers": the sticky header ("Name · Interpreter", bell, menu), the "Your offers" card with one real-shaped offer card ("Offer received: …", date line, place lines, a Solo tag, "Respond by … · Pending offers do not reserve time.", and the four buttons Ask a question, Decline, Review, Accept), and the fixed bottom bar from `INTERPRETER_BOTTOM_NAV` with Home active. The offer is an invented job; the interpreter name is invented.
- **Tablet.** The real agency calendar in Day view: the "Agency calendar" title, the Job View / Interpreter View toggle, the Month / Week / Day switch with Day active, a date line, and three or four full Day cards (title, time range, "Organization: …", status pill). Titles wrap or fit; none is cut mid-word.
- **Desktop.** "Requests & assignments" unchanged; the rail icons come from the real agency nav data.
- **Unchanged guarantees.** The no-occlusion rule and test (geometry in numbers, browser at every width), badges in a row above the devices, reduced motion and below 1280px nothing moves, server HTML complete with scripts off, Dark Mode stays light.

## The tour: five rows

Each row is copy (real text) beside a drawing (`aria-hidden`, caption "Invented data"), alternating sides from 768px, stacked below. All copy is in `content.ts` and covered by the banned-word and claims tests.

1. **Request intake** (unchanged): forwarded email, structured draft, staff review, then offered.
2. **Roster, credentials and ODHH rules:** the real roster screenshot with a callout on "Credentials: NIC Advanced", and the travel-time rule card (ODHH, in person or hybrid only).
3. **Hours review and timesheets:** the real row format, "Scheduled …" over "Actual …" with the difference and an approve step; the real footnote that approval records the service and is not pay or an invoice; interpreters submit hours from the app or an emailed link. A "Billing preparation" chip marked `Coming soon`.
4. **Website requests and open times:** the real Website requests board (a guest request card with its status chip and "Review request" under "Guest requests awaiting agency review"), and beside it the real read-only open-times page the interpreter shares. Copy follows the honest-wording rules above.
5. **Standalone interpreter workspace:** a spotlight that works with no agency: My work (Jobs and Expenses tabs with a personal job row), Mileage totals ("Reported for reimbursement", "Approved by agencies"), a CEU card, a Prep glossary card, and a personal invoice card `INV-0001` marked `Coming soon` (hours and miles, no amount). This row replaces the current mobile row and keeps its message that personal records are private (the sourced wording: jobs, expenses, CEUs and glossary).

## Data, files and tests

- Drawing text lives in `showcaseData.ts` and a new `showcaseTourData.ts` (keeps each file small); the existing leak, banned-word and strict string-literal grounding tests cover both. New grounded labels are matched against the app's own strings; fragments joined to a value are listed. The exemption list becomes empty (the test asserts it).
- New files (indicative): `device/PhoneHomeScreen.tsx`, `device/CalendarDayScreen.tsx` (replacing `CalendarScreen` and `PhoneScreen`), `device/PhoneFrame` additions in `DeviceFrame.tsx`, `tour/HoursReviewVisual.tsx`, `tour/WebsiteOpenTimesVisual.tsx`, `tour/StandaloneVisual.tsx` (replacing `MobileWorkVisual`), `ProductTour.tsx` extended to five rows.
- Tests: the geometry test with the new layout and the text-size floors (body 10px, phone nav labels 8px, computed from the same constants); the grounding test over all new labels; "the phone's bottom bar is exactly `INTERPRETER_BOTTOM_NAV`" (labels in order, Home active); rendering tests per new component (text present, aria-hidden, no `$`, no client code); tour order and honest-wording tests (no "public link", no "straight onto"); Billing and invoices carry `Coming soon`. Browser at 1280, 1100, 1024, 768, 390 and 320px: no-occlusion at the parallax extremes, no horizontal scroll, the tablet hidden below 768px, scripts off, reduced motion, Dark Mode preview, same-origin requests, a computed minimum text size check, and the build's first-load JS.

## Edge cases the design handles

The 1280px window (the narrowest overlapped stage) and a 1279px window (the stacked layout); a very long invented organization name (Day cards wrap or truncate with the product's own behavior, not mid-word at the card width); a signed-in Dark Mode viewer; scripts off; reduced motion; a 320px phone where the real-size phone frame scales down with its container; the demo-URL buttons absent.

## Left to the builder

Exact device sizes and frame styling, which invented job and organization to draw, the order of cards within each row's drawing, the em design width of each screen, the exact bullet wording within the honest-wording rules, and the file split.
