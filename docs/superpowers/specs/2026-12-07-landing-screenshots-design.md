# Landing page screenshots (Phase 40d): real captures in MacBook and iPhone frames, a two-track marquee, editorial spotlights: design

Date: 2026-12-07. Branch `feat/landing-screenshots` (off `main` at `1af3f95`). Requested by the owner with three reference pages (a dual-track device gallery and two bold-plus-light editorial rows); data approach and scope confirmed the same day. Builds on `2026-12-07-landing-polish-design.md` and `…-landing-showcase-design.md`; everything not changed here (palette lock, claims rules, server-first markup, env-var holds) stands.

## Intent

The landing page's pictures are hand-drawn HTML copies of the app. They are faithful (every label is grounded in the app's own strings) but they are still drawings, and prospects trust a real screen more. Replace them with crisp 2x screenshots of the real app, framed in realistic MacBook and iPhone bezels, shown three ways: the hero devices, a gallery band of two opposing marquee tracks, and the product tour's editorial spotlight rows. Make the captures reproducible, so they can be refreshed whenever the UI changes, and make it impossible for a real name, a real inbox, a dollar amount or a not-yet-live feature to reach a screenshot.

## Goals, non-goals, anti-goals

- Goals: 11 real screenshots (5 desktop 1440x900, 6 mobile 390x844, each captured at 2x) from a database that holds only invented people; one command regenerates them; every capture passes automated text checks before it is saved; CSS MacBook and iPhone frames; a CSS-only marquee (left on the top track, right on the bottom) that pauses on hover, keyboard focus and a visible button, and is a static swipeable row under reduced motion; first-load JS stays within 170 kB (129 kB today) and the page adds no layout shift.
- Non-goals: touching `terpdesk_demo`, production or its database; setting `NEXT_PUBLIC_DEMO_URL` or `NEXT_PUBLIC_DEMO_VIDEO_ID`; photos of hands holding phones (the third reference's cut-outs); video; a carousel; a new runtime dependency; changing any app page to suit a screenshot.
- Anti-goals: a screenshot that shows a real name or inbox, a `$` or price, "demo" or "sandbox", an `example.test` address, or a feature that production does not have live (Billing, personal invoices); a dark page (the references are dark; ours stays forest and cream); a claim the app does not back.

## Constraints

- Everything from the earlier landing designs: existing palette tokens (any new device colour is a `--device-*` token declared on `.terp-landing`, with the Dark Mode reset the palette test requires), banned words in copy (`$`, prices, "HIPAA compliant", "SOC 2", "instant", em-dash, guarantee), files at most about 300 lines, no `any`, no new runtime dependency, server components except the one pause button.
- The capture database is `terpdesk_shots` on a **loopback** host. The production database lives on a remote RDS host; a guard rejects any non-loopback host, so the seed can not reach it even by mistake. Production and `terpdesk_demo` are never read or written.
- Screenshots show what production shows, not what the demo shows: the capture build runs with `NEXT_PUBLIC_DEMO_MODE` and `NEXT_PUBLIC_BILLING_ENABLED` unset (the sidebar's Billing item then carries its "Later" marker and Hours review hides the approved-travel field) and Interpreter Pro gating off, as in production today. `/billing`, `/my-work/invoices`, settings and profile pages are not captured.
- Text size (amended): a screenshot is a picture of a whole screen, so the earlier 10px body-text floor does not apply to text inside it (at 1440 wide shown 600px across, 14px UI text is about 6px). The cost is stated here, not hidden: each screenshot carries alt text that gives its content, and the copy beside it says the same thing in readable type. The floor still applies to everything the page itself sets.

## Approaches considered

- **A (chosen): real captures from a dedicated invented-people database, CSS frames, CSS marquee.** Crisp at any pixel density, a few kB of CSS for the frames, no JavaScript for the motion, and the data is clean at the source.
- B: capture from `terpdesk_demo` and rewrite names in the page at capture time (how the current roster image was made). Brittle (a missed element leaks), and the demo's two sign-in interpreters are real people with real inboxes. Rejected.
- C: re-seed `terpdesk_demo` with invented people. Wipes the sandbox the team uses; the owner has held that. Rejected.
- D: photographic or PNG device mockups. Heavier, soft at 2x, off-palette in dark titanium. Rejected for CSS frames.
- E: a JavaScript marquee (framer-motion). Adds bundle and main-thread work for something CSS does. Rejected.

## The capture database

- **Seed option.** `scripts/seed-demo-agency.ts` gains a persona: `SEED_PERSONA=shots` (default stays the existing demo persona, unchanged). The shots persona lives in `scripts/demo/personas.ts`: an invented agency admin ("Evergreen Admin", no "Demo"), eight invented interpreters with plausible names, certifications and cities, one of whom signs in on the phone (the invented "Morgan Vale"), and the existing fictional clients. No row holds a real name or a real inbox.
- **Emails.** Where the app shows an email (the roster cards), the persona uses one invented reserved domain, and the capture check allows only that domain (an allow-list, stricter than banning `example.test`). Where the schema allows an interpreter without an email, the persona leaves it empty.
- **Content the pages need.** The seed fixtures are checked page by page and topped up for what is thin: at least two website requests awaiting review (the demo shows none), an offer awaiting response on the signed-in interpreter's Home, a personal job, an expense, mileage legs, a CEU entry and a Prep glossary term for My work, Mileage and Prep, and a draft request, a partly staffed request and a request awaiting hours on the board. Dates are anchored to the moment the seed runs, as today.
- **The guard.** `scripts/demo/guard.ts` generalises: for the shots persona it requires `SHOTS_CONFIRM=yes`, `SHOTS_DATABASE_URL`, the database named exactly `terpdesk_shots`, a loopback host, and not the same database as `DATABASE_URL`; the connected `current_database()` is confirmed twice, as today, and the existing demo rules are unchanged (their tests keep passing). Signature pictures for on-site hours go only to the bucket named in `DEMO_S3_BUCKET_NAME`, under the existing per-request prefix, and are removed on re-seed; a missing bucket skips them.
- **Creating the database** is one `CREATE DATABASE terpdesk_shots` on the local Postgres plus the schema (the initial migration, the manual migrations through 0022, and the runtime columns the demo seed already adds). It is an execution step that runs only after the plan is approved, and is described in the plan, not done here.

## The capture script

- `npm run shots` (`scripts/marketing-shots.mts`) starts a production build of the app against `terpdesk_shots` (the child process gets `DATABASE_URL` set explicitly to the shots URL, the demo and billing flags unset, and the script first asserts `current_database()` is `terpdesk_shots`), signs in with minted session cookies as the harness already does, and runs a manifest.
- **Manifest** (`scripts/marketing/shots.manifest.ts`): per shot, an id, route, role (agency or the invented interpreter), viewport (1440x900 or 390x844, deviceScaleFactor 2), a selector to wait for, an optional scroll (Home scrolled to the offers), and the frame it goes in. Desktop: `/requests`, `/calendar` (Day view), `/interpreters`, `/hours-review`, `/website-requests`. Mobile: `/interpreter-home`, `/jobs`, `/interpreter-calendar`, `/mileage`, `/my-work`, `/prep`.
- **Checks before saving** (a pure function, unit-tested): the page's visible text must not match `$` or a price, `demo`, `sandbox`, `example.test`, any email not on the persona domain, any name from the real-names list (the one the landing tests already hold, plus the people in `scripts/demo/fixtures.ts`), "Coming soon" presented as live, or an error or empty-state message; and the page must show at least a minimum amount of real content. A failure names the shot and the offending text and saves nothing.
- **Output.** `public/marketing/shots/<id>.webp` (about 1,100 px wide for desktop, 780 px for mobile, quality tuned for a cap of about 110 kB each) and `shots.json` (id, width, height, alt text, and the page's visible text, so a reviewer can diff what a screenshot shows). A git-ignored contact sheet is written for the owner to look at before anything is committed. Playwright is added as a dev dependency; the page never loads it.

## The page

- **Frames.** `DeviceFrame` gains a `macbook` kind (dark bezel, camera, a metal hinge and base from `--device-*` tokens) beside the phone frame already built; the phone gets a Dynamic Island and dark titanium side rail. Frames are server markup; an image is `next/image` with `unoptimized`, explicit width and height, lazy except the hero pair.
- **Hero.** The 3-device stage becomes a MacBook (centre, `/requests`) and an iPhone (right, Home with the offer) holding real screenshots; the tablet is dropped (the owner asked for MacBook and iPhone frames only). The geometry file, parallax from 1280px, stacking below, and the no-occlusion test are kept and updated for two devices.
- **Gallery band** ("Every screen, one workspace" style heading, set in the bold-plus-light pair): two tracks. Top: five MacBooks gliding left. Bottom: six iPhones gliding right. Each track holds its set twice for a seamless loop (the second copy `aria-hidden` and not focusable), items have fixed widths so the loop is exact, edges fade into the page, and the whole band reserves its height. Pausing: `:hover` and `:focus-within` pause both tracks; a small button ("Pause motion" / "Play motion", the one client island, shown only once scripts have run) toggles a `data-paused` attribute; under `prefers-reduced-motion` the tracks do not animate, show one set, and scroll sideways by touch or keyboard with snap.
- **Spotlights.** The tour's five rows keep their approved copy and order and become editorial rows: a bold-plus-light headline pair, the copy, and a framed real screenshot. Rows: staffing and intake (the Requests board; the forwarded-email picture stays a drawing, since an email is not an app screen), roster, credentials and ODHH rules (`/interpreters`), hours review (`/hours-review`), website requests and open times (`/website-requests`), and the standalone interpreter workspace (the phone, `/my-work`, with the Mileage shot beside it). The travel-time rule card stays drawn unless the settings panel that shows it passes the checks as a twelfth shot. "Coming soon" labels on billing and invoices stay in the copy.
- **Retired.** The hand-drawn screens (`RequestsScreen`, `CalendarDayScreen`, `PhoneHomeScreen`, the tour visuals that become screenshots) and the strict label-grounding test that guarded them are removed with them; the checks above and the manifest take over that job.

## Tests

The capture checks (each banned pattern, the persona-domain allow-list, a clean page passes); the guard (loopback only, exact name, rejects the production host, demo rules unchanged); the manifest (every file exists, is the size recorded, within its cap, route list as agreed, no excluded route); the marquee (set duplicated, copy `aria-hidden`, fixed sizes, pause rules present for hover, focus and the attribute, reduced-motion rule present, the button is the only client code); the frames (MacBook and iPhone parts); the palette lock over the new device tokens; alt text per image; the page's order and heading count. Then the full suite, a production build with the first-load JS number, and the browser at 1920, 1280, 1279, 1100, 1024, 768, 390 and 320 px: no horizontal scroll, no occlusion in the hero, animation running and then paused (hover, focus, button), reduced motion, scripts off, Dark Mode preview, same-origin requests only, and a measure of cumulative layout shift.

## Edge cases the design handles

A page that renders an error or an empty state at capture (the check refuses it); a route whose content is thin until the seed tops it up; screenshots that go stale (re-run the script; dates re-anchor); a real name added to the seed later (the checks fail the capture); scripts off (the marquee still moves by CSS and the pause button is absent); a touch device (focus and the button, not hover, pause); 320px (frames shrink with their container); the demo-URL buttons absent.

## My calls (for the owner to confirm in review)

1. The hero drops the tablet and becomes MacBook plus iPhone.
2. Text inside screenshots is exempt from the 10px floor, with alt text and copy carrying the content.
3. The tour stays five rows (not three) with the approved copy; only the visuals change. The intake row's email picture stays drawn.
4. Persona emails are one invented reserved domain, allow-listed, or empty where the schema allows.
5. The capture build mirrors production flags, so Billing shows its "Later" marker and Hours review hides approved travel.
6. Desktop is captured at 1440x900 as asked; if the first look is too small at display size, the builder may use 1280x800 and says so.

## Left to the builder

Exact frame styling and the device tokens' values, track speed and item sizes, the editorial headline wording within the claims rules, which invented people and jobs fill each page, WebP quality, the contact sheet's layout, and the file split.
