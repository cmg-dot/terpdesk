# Marketing Landing Page (Phase 40) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A polished, Framer Motion landing page at `/` for logged-out visitors (with `/?preview=1` for signed-in reviewers), a click-to-load captioned demo video frame, and contact calls to action, with no third-party code and no stored data.

**Architecture:** `src/app/page.tsx` is a server component that decides what `/` is (redirect, or the page). The page, copy and all headings are server-rendered; `framer-motion` runs only in small client islands under one lazy `LazyMotion` (`domMax`) inside `MotionConfig reducedMotion="user"`. Every hidden-until-seen style is applied only after hydration (a shared `useArmed` flag), so the server HTML, a no-JS visitor and a crawler see everything. All copy and claims live in one reviewable `content.ts`. Pure helpers (preview rule, video id, motion rules) carry the logic so tests do not need a browser.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Tailwind, `framer-motion` 13.4.6 (installed), `next/image`, `next/font` (Inter, already the app's), node test runner with `renderToStaticMarkup`, playwright-core at `scratchpad/pw3` for screenshots and browser checks.

**Spec:** `docs/superpowers/specs/2026-12-07-marketing-landing-design.md`

## Global Constraints

- Zero third-party scripts, fonts, trackers, analytics or cookies. The only third party is the YouTube iframe (`https://www.youtube-nocookie.com/embed/<id>`), drawn only after a click on a valid 11-character id. Nothing from YouTube is requested on page load (the poster is our own image).
- No new route handler, Server Action, form, table, migration or stored data. No change to `src/lib/legal/privacyPolicy.ts` or `termsAndConditions.ts` wording (the proposed Privacy Policy video line stays in the spec until Christy and Kari approve it; `NEXT_PUBLIC_DEMO_VIDEO_ID` stays unset until then).
- Copy rules (a test enforces them over every string in `content.ts`): no "HIPAA compliant" or "HIPAA-compliant", no "zero PHI", no dollar sign or price, no em-dash, no "guarantee". Every claim has a `source`. Every feature has `status: "live" | "soon"`; invoices are `soon`.
- Palette: the default forest and cream tokens, forced by a `.terp-landing` class so no workspace theme (Kari's purple) can reach the page. No ASL Professionals name, logo or theme.
- Accessibility (WCAG 2.2 AA): one `h1`, a skip link, landmarks, tablist keyboard model, 44 px touch targets, `aria-hidden` on decorative layers and badges, alt text on screenshots, nothing autoplays, captions and a transcript for the video, nothing conveyed by motion alone.
- Reduced motion: no transforms, no parallax, no looping animation; reveals are instant; the connector is fully drawn.
- Files at most about 300 lines, no `any`, reuse `BrandLockup`, `OwlLogo` and existing tokens. Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Performance budgets, checked in `next build` output and the browser run: first-load JS for `/` about 170 kB gzipped or less, no layout shift (explicit image sizes), hero image under 150 kB.
- On the demo deployment (`IS_DEMO_MODE`) `/` keeps redirecting to `/login` (my ruling: the sandbox's front door is unchanged). The page is for production.

## Review Focus

- A visitor with JavaScript off, or before hydration, sees the headline, every section heading, every feature card and every link: the server HTML has no inline `opacity: 0` anywhere. Pinned in Tasks 3 and 11.
- `/` signed in redirects (middleware and the page); `/?preview=1` shows the page; `/?preview=2`, `/?preview=1&x`, `/login?preview=1` and `/dashboard?preview=1` do not change. The demo deployment's `/` still goes to `/login`. Pinned in Tasks 1 and 4.
- Every network request on load is same-origin; a click on the video with a valid id adds only `www.youtube-nocookie.com`; an invalid id adds nothing and draws no iframe. Pinned in Tasks 8 and 11.
- A signed-in agency with the ASL Professionals theme at `/?preview=1` still sees forest and cream. Pinned in Tasks 3 and 11.
- Reduced motion: nothing moves and all content shows; with motion allowed, content hidden by the entrance is revealed once it scrolls into view (not stuck hidden if the observer never fires on a tall viewport). Pinned in Tasks 3 and 11.

---

### Task 1: The preview rule and the middleware

**Files:**
- Create: `src/lib/marketing/preview.ts`
- Modify: `src/middleware.ts`
- Test: `tests/marketing/preview.test.ts`

**Interfaces:**
- Produces: `isLandingPreview(pathname: string, search: string): boolean` (true only for pathname exactly `/` and a query whose `preview` value is exactly `1`).
- Consumes: the existing middleware (`ENTRY_PATHS`, `NextRequest`).

- [ ] **Step 1: Write the failing tests.** Pure: true for `("/", "?preview=1")` and `("/", "?a=2&preview=1")`; false for `("/", "")`, `("/", "?preview=2")`, `("/", "?preview=")`, `("/", "?preview=1&preview=2")` (first value counts, so assert the documented choice: only an exact single `1`), `("/login", "?preview=1")`, `("/dashboard", "?preview=1")`, `("//", "?preview=1")`. Middleware (the `registerRedirect.test.ts` style, sessions minted with `encode` as in `tests/requests/idleTimeout.test.ts`): signed-out `/` and `/?preview=1` pass (`NextResponse.next()`); signed-in agency and interpreter `/` redirect to their home; signed-in `/?preview=1` passes; signed-in `/login?preview=1` still redirects; `/?preview=1` with an idle-expired session passes as signed out.
- [ ] **Step 2: Run.** `node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test tests/marketing/preview.test.ts` Expected: FAIL.
- [ ] **Step 3: Implement** `isLandingPreview` and, in the middleware's entry-page branch, let the request through when `isLandingPreview(pathname, search)` is true and the visitor is signed in (signed out already passes).
- [ ] **Step 4: Run.** Expected: PASS. Run `tests/signup/registerRedirect.test.ts` and `tests/requests/idleTimeout.test.ts` too: unchanged.
- [ ] **Step 5: Commit** `feat(marketing): /?preview=1 shows the landing page to a signed-in visitor`.

### Task 2: The contact constant, the content, and the video id

**Files:**
- Create: `src/lib/legal/contact.ts`, `src/lib/marketing/video.ts`, `src/components/marketing/content.ts`
- Modify: `src/lib/legal/privacyPolicy.ts`, `src/lib/legal/termsAndConditions.ts` (the contact block reads the constant; wording unchanged)
- Test: `tests/marketing/content.test.ts`, `tests/marketing/video.test.ts`, `tests/marketing/contact.test.ts`

**Interfaces:**
- Produces: `LEGAL_CONTACT: LegalContact` (the current values, verbatim); `parseVideoId(raw: string | undefined): string | null` (exactly `^[A-Za-z0-9_-]{11}$` after trim, else null); `videoEmbedUrl(id: string): string` (`https://www.youtube-nocookie.com/embed/<id>?autoplay=1&rel=0&cc_load_policy=1&playsinline=1`); in `content.ts`: `type FeatureStatus = "live" | "soon"`, `interface Feature { id: string; title: string; body: string; status: FeatureStatus }`, `interface Step { title: string; body: string }`, `type Audience = "agencies" | "interpreters"`, `AUDIENCES: Record<Audience, { label: string; promise: string; features: Feature[]; steps: Step[] }>`, `interface Claim { id: string; text: string; source: string }`, `CLAIMS: Claim[]` (the six in the spec), `BADGES: { id: string; text: string }[]` (`ODHH travel-time rules built in`, `PHI scrubbed from server logs`, `Auto sign-out after 30 minutes`), `FAQ: { q: string; a: string }[]`, `HERO` (headline lines, agency sentence, interpreter sentence), `NAV: { label: string; href: string }[]`, `DEMO_TRANSCRIPT: string[]` (empty until Christy records).

- [ ] **Step 1: Write the failing tests.** `contact`: `LEGAL_CONTACT` deep-equals the contact block found in both the Privacy Policy and the Terms (both documents use it), and its email, phone and address are non-empty. `video`: accepts `dQw4w9WgXcQ`, `abc_DEF-123`, trims spaces; refuses `""`, `undefined`, 10 and 12 characters, `dQw4w9WgXc!`, `javascript:alert(1)`, `dQw4w9WgXcQ&x=1`, `../../x`; `videoEmbedUrl` is exactly the string above for a valid id and always on `www.youtube-nocookie.com`. `content`: collect every string in `content.ts` (walk the exported structures) and assert none matches `/hipaa[- ]compliant/i`, `/zero phi/i`, `/\$/`, `/guarantee/i`, or the em-dash; every `Claim.source` is non-empty and one of `security.md section 2|4|5`, `Privacy Policy`, `/agencies page copy`; every `Feature.status` is `live` or `soon`; the invoices feature in the interpreters list is `soon` and every other feature is `live`; `BADGES` are exactly the three texts; `AUDIENCES` has 3 to 4 steps each; `CLAIMS` has 6.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Write the copy plainly (short sentences, no jargon beyond ODHH where named), grounded in shipped features and the sources above. Agencies' features: request intake and email import, staffing and offers, hours review and timesheets, billing preparation, interpreter roster and join codes, calendar. Interpreters' features: offers and availability, calendar and mileage, prep materials, personal work records (jobs, expenses, CEUs, glossary), calendar feed and open-times links, personal invoices (`soon`). No prices.
- [ ] **Step 4: Run.** Expected: PASS, and `tests/signup`/legal tests unchanged.
- [ ] **Step 5: Commit** `feat(marketing): copy and claims with their sources, the contact constant, the video id check`.

### Task 3: The motion foundation and the palette

**Files:**
- Create: `src/components/marketing/motionRules.ts`, `src/components/marketing/useArmed.ts`, `src/components/marketing/MotionRoot.tsx`, `src/components/marketing/Reveal.tsx`, `src/app/landing.css`
- Test: `tests/marketing/motion.test.ts`, `tests/marketing/palette.test.ts`

**Interfaces:**
- Produces: `SPRING = { type: "spring", stiffness: 400, damping: 30 } as const`; `shouldHide(s: { armed: boolean; inView: boolean; reduce: boolean }): boolean` (true only when armed, not in view and not reduce); `useArmed(): boolean` (false on the server and the first client render, true after mount); `MotionRoot({ children })` (client: `LazyMotion` with `features={() => import("framer-motion").then((m) => m.domMax)}`, `strict`, inside `MotionConfig reducedMotion="user"`); `Reveal({ children, delay?, className?, as? })` (client): a `m.div` with `initial={false}`, `animate` toward `{ opacity: 0, y: 20 }` with `{ duration: 0 }` when `shouldHide` and toward `{ opacity: 1, y: 0 }` with a 0.5 s ease-out otherwise, using `useInView(ref, { once: true, amount: 0.2 })`; `.terp-landing` in `landing.css` re-declaring the default palette tokens (`--canvas --surface --forest --forest-hover --forest-soft --forest-rgb --tint --tint-ink --accent` and the mint family) with the same values as `:root` in `globals.css`.

- [ ] **Step 1: Write the failing tests.** `motionRules`: `shouldHide` truth table (only `armed && !inView && !reduce` is true); `SPRING` equals the spec's numbers. Static render of `<Reveal>` inside `<MotionRoot>` via `renderToStaticMarkup`: the output contains the child text and NO `opacity:0` and no `opacity: 0` (this is the no-JS guarantee); `useArmed` initial value false (render a probe component). `palette`: parse `landing.css` and `globals.css`; for each token listed, the `.terp-landing` value equals the `:root` default value; the file has no `data-theme` selector.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Under reduced motion (`useReducedMotion()`), `Reveal` never hides. A guard against being stuck hidden: if `armed` and the element is already above or within the viewport at mount, `useInView` resolves on its first observer callback; also reveal everything after a 2 s timer if the observer has not fired (so a headless or odd viewport never leaves content invisible).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): motion foundation that never hides content on the server, and a locked palette`.

### Task 4: The page, its logic, the shell and the search files

**Files:**
- Create: `src/components/marketing/Landing.tsx` (composes sections; sections are added by later tasks), `src/components/marketing/SiteHeader.tsx`, `src/components/marketing/SiteFooter.tsx`, `src/components/marketing/SkipLink.tsx`, `src/components/marketing/seo.ts`, `src/app/robots.ts`, `src/app/sitemap.ts`
- Modify: `src/app/page.tsx`, `next.config.mjs`
- Test: `tests/marketing/page.test.ts`, `tests/marketing/shell.test.ts`, `tests/marketing/seo.test.ts`

**Interfaces:**
- Consumes: `isLandingPreview` (Task 1), `LEGAL_CONTACT`, `NAV`, `HERO` (Task 2), `MotionRoot`, `getServerSession(authOptions)`, `homePathForRole`, `IS_DEMO_MODE`, `getBaseUrl`.
- Produces: `src/app/page.tsx` default `Home({ searchParams })` and `generateMetadata({ searchParams })`; `Landing({ workspaceHref }: { workspaceHref: string | null })`; `SiteHeader({ workspaceHref })` (logo lockup, nav anchors, `Sign in` to `/login`, "Contact us" `mailto:`, and "Open your workspace" when `workspaceHref` is set; a compact mobile menu, client island); `SiteFooter()` (the owner line "terpDESK is owned and operated by Christy McDade Interpreting Services", address, `mailto:` and `tel:` from `LEGAL_CONTACT`, Terms, Privacy, Sign in); `SkipLink()` (to `#main`); `seoFor(preview: boolean)` returning the `Metadata` (title `terpDESK | Your interpreting business. One place.`, description, `alternates.canonical: "/"`, Open Graph and Twitter with `/marketing/og.png`, `robots: { index: false, follow: false }` only when `preview`).

- [ ] **Step 1: Write the failing tests.** `page` (call the server function with the session helper mocked as in the harness): demo mode redirects to `/login`; no session renders the landing with no workspace button; a signed-in agency without preview redirects to `/dashboard` and an interpreter to `/interpreter-home`; with `preview=1` the page renders and "Open your workspace" points at the role's home; `preview=2` redirects; an idle-expired session counts as signed out. `shell` (`renderToStaticMarkup`): one `h1` in the composed page, a skip link whose href is `#main` and a `<main id="main">`, header and footer landmarks, the footer's `mailto:` and `tel:` hrefs equal `LEGAL_CONTACT`, links to `/terms`, `/privacy`, `/login`, `/signup/interpreter`; the demo button is absent when `NEXT_PUBLIC_DEMO_URL` is unset and its href equals the variable when set (an `https://` address; anything else is treated as unset). `seo`: `seoFor(false)` has no `robots` and a `/` canonical; `seoFor(true)` is noindex; `robots()` allows `/`, `/terms`, `/privacy` and disallows every prefix in `AGENCY_PREFIXES` and `INTERPRETER_PREFIXES` plus `/api/`, `/open-times/`, `/timesheet/`, `/job-details/`, `/book`, `/verify-claim`, `/reset-password`, `/signup`; `sitemap()` lists exactly `/`, `/terms`, `/privacy` on the base URL; `next.config.mjs` `headers()` returns, for source `/`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and still returns the existing `/open-times/:token*` rule.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The page wraps everything in `<div className="terp-landing">` inside `MotionRoot`, imports `landing.css`, and renders a `<noscript>` note-free (no content depends on it). `Landing` renders the shell with placeholder sections empty until Tasks 6 to 9 add them (the shell tests then run against the full composition at the end).
- [ ] **Step 4: Run, then `npx tsc --noEmit`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): the landing page shell, search files and headers on /`.

### Task 5: Screenshots, poster and Open Graph image (assets)

**Files:**
- Create: `public/marketing/showcase-agency.webp`, `showcase-interpreter.webp`, `feature-calendar.webp`, `feature-hours.webp`, `demo-poster.webp`, `og.png` (1200 by 630); scratch (outside the repo): `scratchpad/scratch33/shots76.mjs`
- Test: `tests/marketing/assets.test.ts`

**Interfaces:**
- Produces: the files above, each with a known width and height recorded in `src/components/marketing/assets.ts` (`ASSETS: Record<string, { src: string; width: number; height: number; alt: string }>`), alt text written as a plain description of what the screen shows.

- [ ] **Step 1: Write the failing test:** every `ASSETS` entry's file exists, is under the size cap (hero showcase at most 150 kB, others at most 120 kB, `og.png` at most 300 kB), its real pixel size matches the recorded width and height (read the file header), `alt` is non-empty and not a filename, and `og.png` is 1200 by 630.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Capture** with the production build on `terpdesk_demo` (the `prod54.mjs` helper) and a minted session for the demo's agency login and one demo interpreter: the agency Requests and Staffing board, an interpreter's offer or job page, the calendar and the hours review, at 2x, cropped to the content area. Scan the captured page text for anything not in the demo's fictional set before saving; save as WebP (quality chosen to meet the caps). Build `demo-poster.webp` and `og.png` from the owl and the forest and cream palette with the headline (an HTML page screenshotted at the right size). Stop the server and remove synthetic rows.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): product screenshots, demo poster and Open Graph image from the demo data`.

### Task 6: The hero and the layered product showcase

**Files:**
- Create: `src/components/marketing/Hero.tsx`, `src/components/marketing/ProductShowcase.tsx`, `src/components/marketing/FloatingBadge.tsx`, `src/components/marketing/CtaButton.tsx`, `src/components/marketing/parallax.ts`
- Modify: `src/components/marketing/Landing.tsx`
- Test: `tests/marketing/hero.test.ts`, `tests/marketing/parallax.test.ts`

**Interfaces:**
- Consumes: `HERO`, `BADGES`, `ASSETS`, `SPRING`, `Reveal`, `MotionRoot`.
- Produces: `parallaxRange(layer: "back" | "main" | "badge", reduce: boolean, wide: boolean): [number, number]` (pixel travel: back about 12, main about 24, badge about 36 over the section; `[0, 0]` when `reduce` or not `wide`); `Hero({ demoHref, contactHref })`; `ProductShowcase()` (browser-style frame with the agency screenshot, the interpreter screenshot behind it, three floating badges in front; `useScroll` on the section with `useTransform` using `parallaxRange`); `FloatingBadge({ text, className })` (decorative, `aria-hidden`); `CtaButton({ href, variant: "primary" | "quiet", children })` (`m.a` with `whileHover={{ y: -1 }}`, `whileTap={{ scale: 0.98 }}`, `SPRING`, minimum 44 px high).

- [ ] **Step 1: Write the failing tests.** `parallax`: ranges for each layer; `[0, 0]` for reduce and for narrow. `hero` (static render): the `h1` holds the headline text and has no inline `opacity` style or `data-reveal` ancestor that hides it; the two audience sentences, both buttons ("Explore live demo" only when the demo href exists, "Talk to us" as `mailto:`) and the three badges' texts are present; badges are inside `aria-hidden` containers; every `img` has non-empty `alt`, explicit `width` and `height`, and the main screenshot has `priority` (`fetchpriority="high"` in the markup); no text contains a banned word (reuse the content test's matcher).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** The headline and sentences render visible in the server HTML; the staggered entrance (80 ms apart, opacity and a 16 px rise) animates only the buttons, the showcase layers and the badges, through the armed pattern from Task 3 (never the headline). Parallax is on from the `md` breakpoint only.
- [ ] **Step 4: Run, then `npx tsc --noEmit` and `npm run lint`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): hero with a staggered entrance and a layered, scroll-linked product showcase`.

### Task 7: The audience switcher and the workflow connector

**Files:**
- Create: `src/components/marketing/AudienceSwitcher.tsx`, `src/components/marketing/FeatureCard.tsx`, `src/components/marketing/WorkflowConnector.tsx`, `src/components/marketing/tabs.ts`, `src/components/marketing/workflow.ts`
- Modify: `src/components/marketing/Landing.tsx`
- Test: `tests/marketing/switcher.test.ts`, `tests/marketing/workflow.test.ts`

**Interfaces:**
- Produces: `nextTab(current: Audience, key: string): Audience` (ArrowRight and ArrowLeft cycle, Home goes to agencies, End to interpreters, anything else returns `current`); `audienceFromHash(hash: string): Audience | null` (`#agencies`, `#interpreters`); `litSteps(progress: number, count: number): number` (how many step nodes are lit for scroll progress 0 to 1, clamped, with the last node lighting at progress 1); `AudienceSwitcher({ initial })` (`role="tablist"` with roving tabindex, `aria-selected`, `aria-controls`; the pill is `m.span layoutId="audience-pill"` with `SPRING`; the panel changes with `AnimatePresence mode="wait"`); `FeatureCard({ feature })` (spring hover `y: -4`; a "Coming soon" chip when `status === "soon"`); `WorkflowConnector({ steps })` (an SVG line, vertical below `md` and horizontal from `md`, `pathLength` from `useScroll` progress through the steps, nodes lit by `litSteps`; fully drawn and all lit under reduced motion).

- [ ] **Step 1: Write the failing tests.** `nextTab` for each key; `audienceFromHash` for both hashes, `#x` and empty; `litSteps(0,4)` is 0, `(0.5,4)` is 2, `(1,4)` is 4, `(-1,4)` is 0, `(2,4)` is 4. Static render: the tablist has two tabs with the right roles and `aria-controls`; exactly one panel is visible and the other is `hidden` (not removed, so the text is in the server HTML for crawlers and no-JS); the interpreters panel shows a "Coming soon" chip on the invoices card and none on any other card; the connector renders every step's title and body as text in order (the line is `aria-hidden`).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Both panels are in the server HTML; the inactive one is `hidden` until selected (the entrance animation is cosmetic on top). Cards use `Reveal` with a stagger.
- [ ] **Step 4: Run, then tsc and lint.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): audience switcher with a shared-layout pill and a scroll-drawn workflow connector`.

### Task 8: The demo video section

**Files:**
- Create: `src/components/marketing/DemoVideo.tsx`, `src/components/marketing/Transcript.tsx`
- Modify: `src/components/marketing/Landing.tsx`
- Test: `tests/marketing/video.test.ts` (extend), `tests/marketing/demoVideo.test.ts`

**Interfaces:**
- Consumes: `parseVideoId`, `videoEmbedUrl`, `DEMO_TRANSCRIPT`, `ASSETS["demo-poster"]`, `SPRING`.
- Produces: `DemoVideo({ videoId, transcript }: { videoId: string | null; transcript: string[] })`. With `videoId === null`: a card reading "Demo Walkthrough Coming Soon: Narrated by Christy", a note that captions and a full transcript will come with the video, the live-demo button if configured, no play button and no iframe. With an id: the poster and a play button (a real `<button>` with an accessible name, spring press); on click the iframe replaces the poster (`title`, `referrerPolicy="strict-origin-when-cross-origin"`, `allow="autoplay; encrypted-media; picture-in-picture"`, `allowFullScreen`, `loading="lazy"`). `Transcript({ paragraphs })`: renders nothing when empty; otherwise a button with `aria-expanded` and `aria-controls` that shows and hides the region.

- [ ] **Step 1: Write the failing tests.** With `videoId` null: the coming-soon text, no `iframe`, no `button` named like play; with a valid id: a play button, NO `iframe` and no `youtube` string anywhere in the server markup (the poster is `/marketing/...`); an invalid id passed through `parseVideoId` gives the coming-soon card; the transcript is absent for `[]`, present and collapsed (`aria-expanded="false"`, region `hidden`) for paragraphs; a component test that renders the state after a click (use the exported inner view with `playing: true`) has exactly one `iframe` whose `src` is `videoEmbedUrl(id)` and nothing else third-party. The server component reads `process.env.NEXT_PUBLIC_DEMO_VIDEO_ID` through `parseVideoId` only.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, then tsc and lint.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): click-to-load captioned demo video frame with a collapsible transcript`.

### Task 9: Security, FAQ, closing call to action

**Files:**
- Create: `src/components/marketing/SecuritySection.tsx`, `src/components/marketing/FaqSection.tsx`, `src/components/marketing/ClosingCta.tsx`
- Modify: `src/components/marketing/Landing.tsx`
- Test: `tests/marketing/sections.test.ts`

**Interfaces:**
- Consumes: `CLAIMS`, `FAQ`, `LEGAL_CONTACT`, `CtaButton`, `Reveal`.
- Produces: `SecuritySection()` (the six claims as a list, each with a small source note in plain words, and links to `/privacy` and `/terms`), `FaqSection()` (native `<details>` and `<summary>`, so it works without JS), `ClosingCta({ demoHref })` ("Contact us for agency onboarding" as `mailto:` and `tel:`, "Explore live demo" when configured, "Interpreters: create your account" to `/signup/interpreter`).

- [ ] **Step 1: Write the failing tests.** The composed page (all sections) has: exactly one `h1`; `h2`s in the expected order; every `CLAIMS` text appears once; no word from the banned list anywhere in the whole page markup; no `$`; the FAQ uses `details`; the closing section's three actions with the right hrefs; the whole page's anchors in `NAV` all resolve to an `id` that exists in the markup.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run, then tsc and lint.** Expected: PASS. Also run all of `tests/marketing`.
- [ ] **Step 5: Commit** `feat(marketing): security statements with sources, FAQ and the closing call to action`.

### Task 10: Security note, the full suite, build budgets

**Files:**
- Modify: `security.md` (new section "8. Public marketing page")
- Test: the full suite; the build

**Interfaces:** none new.

- [ ] **Step 1: Write the `security.md` section:** no third-party scripts, fonts, trackers or cookies; no forms, actions or stored data; the only third party is the YouTube-nocookie iframe, drawn only after a click on a validated 11-character id (the variable can never inject another address); `?preview=1` only skips the signed-in redirect and is `noindex`; the claims each have a source and a test bans unprovable words; a future site-wide CSP must allow `frame-src https://www.youtube-nocookie.com`; headers set on `/`.
- [ ] **Step 2: Run `npm test`, `npx tsc --noEmit`, `npm run lint`.** Expected: all green (the 1434 existing plus the new tests).
- [ ] **Step 3: Run `next build` and read the route table:** record the first-load JS for `/`. Expected: about 170 kB or less. If over, move the heaviest island behind `next/dynamic` (the workflow connector and the video frame are the candidates) and rebuild; ledger the number.
- [ ] **Step 4: Commit** `docs(security): the public marketing page`.

### Task 11: Browser verification

**Files:**
- Scratch (outside the repo): `scratchpad/scratch33/check76.mjs`

**Interfaces:** none new.

- [ ] **Step 1: Run the production build on `terpdesk_demo`** (the `prod54.mjs` helper, `NEXT_PUBLIC_DEMO_MODE` false, with `NEXT_PUBLIC_DEMO_URL=https://demo.example.test/login` and no video id), and check at **1280, 768 and 390 px**: every section renders and nothing overflows horizontally; the header menu works on a phone; the switcher changes panels by click and by arrow keys and the pill moves (the pill's box changes); the connector line's drawn length grows while scrolling; the showcase layers move between two scroll positions at 1280 and do not at 390; the skip link focuses `#main`; Tab order reaches every link and button.
- [ ] **Step 2: Network.** Record every request on load: all are same-origin. Restart with a valid video id and a fake id value: before a click still all same-origin and no `iframe`; after the click exactly one `iframe` to `www.youtube-nocookie.com` (assert its `src`); with an invalid id value (`abc`) no play button and no `iframe`.
- [ ] **Step 3: No JavaScript.** With `javaScriptEnabled: false` the page text includes the headline, every section heading, every feature card title, the claims, the FAQ questions and the footer links. With JS on, but the first screenshot taken before hydration, the headline is visible. No inline `opacity:0` in the raw HTML (`curl` the page).
- [ ] **Step 4: Reduced motion.** With `reducedMotion: "reduce"`: no element changes transform when scrolling, the connector is fully drawn, every card is visible without scrolling to it, and tabs still switch.
- [ ] **Step 5: Sessions.** A signed-in agency with the ASL Professionals theme (minted cookie with `theme: "asl_professionals"`) at `/` is redirected to `/dashboard`; at `/?preview=1` the page shows the forest and cream tokens (read `--forest` from `getComputedStyle` of the page root: `rgb(11, 59, 50)`) and an "Open your workspace" link; a signed-in interpreter likewise; signed out has no such link. Take one screenshot per width and per state; clean the demo data and stop the server.
- [ ] **Step 6: Commit** nothing (verification only); ledger the results.

### Task 12: Whole-branch review and hand-off

- [ ] **Step 1:** Run the review package script for `main..HEAD` and have a fresh reviewer (the most capable model; the owner has asked for a whole-branch review in this workflow) check it against this plan's Review Focus, the spec, `security.md` and `CLAUDE.md`.
- [ ] **Step 2:** Fix Critical and Important findings in ONE pass, each with a test that fails first; ledger the minors.
- [ ] **Step 3:** Stop. Do not merge or push: report the branch head, the test count, the build size, the browser results and what the owner must do outside the code (set `NEXT_PUBLIC_DEMO_URL` on Vercel; the video id, captions and transcript after Christy records; approval of the Privacy Policy video line before the id is set; copy sign-off by Christy and Kari from the live preview). Merge and push only on the owner's go-ahead.
