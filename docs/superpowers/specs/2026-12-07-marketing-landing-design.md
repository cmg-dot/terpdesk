# Phase 40: terpDESK public marketing landing page (`myterpdesk.com`): design

Date: 2026-12-07. Branch `feat/marketing-landing` (off `main` at `a1db64e`). Requested by Christy (sales page to share when calling prospective interpreting agencies); scope and answers confirmed by the owner the same day.

## Intent

A senior-level SaaS landing page at `/` for a logged-out visitor: what terpDESK is, who it is for (agencies and interpreters), how it works, a demo video Christy will narrate, and a clear way to talk to us. It must feel like the product: forest green and warm cream, the owl, calm and precise, with real motion craft. It must also be honest (every claim traceable to `security.md`, the Privacy Policy or shipped code) and accessible to the Deaf and interpreting community it is written for.

## Goals, non-goals, anti-goals

- Goals: a polished page built with `framer-motion`; real product screenshots with layered depth; an interactive Agency / Interpreter switcher; a click-to-play demo video frame ready for a voiceover; calls to action that need no new infrastructure.
- Non-goals (v1): a lead form or any stored visitor data, analytics, pricing tables, customer logos or testimonials, a blog, a CSP for the whole site, an ASL-interpreted video (a later option).
- Anti-goals: any third-party script, font, tracker or cookie; claiming "HIPAA compliant"; absolute claims we cannot prove ("zero PHI"); advertising a feature that is not live in production as if it were; Kari's ASL Professionals branding anywhere; content that is invisible without JavaScript.

## Decisions (the owner's)

1. `/` for a signed-in visitor keeps today's redirect to their workspace (Josie's testers). `/?preview=1` shows the page even when signed in, for Christy and the owner.
2. Calls to action: **option A**. Email and phone from the legal contact block, plus a live-demo button. No form, no new table, no new spam surface.
3. Demo video: click-to-load `youtube-nocookie.com`, driven by an environment variable. Until it is set the frame reads "Demo Walkthrough Coming Soon: Narrated by Christy". Closed captions and a collapsible on-page transcript are required.
4. "Explore Live Demo" goes to `NEXT_PUBLIC_DEMO_URL` (the demo's sign-in or chooser page, no credentials in the page or its code). With the variable unset the button is not drawn.
5. No dollar price for Interpreter Pro while its gating is off. No public agency pricing: "Contact us for agency onboarding".
6. Agency-neutral: the default forest and cream theme and the owl only. The footer credits "Christy McDade Interpreting Services", matching the Privacy Policy.
7. Claims are grounded in `security.md` and the Privacy Policy. The owner shares the live preview with Christy and Kari for copy sign-off.

## Approaches considered

- **A (chosen): server-rendered page with small client islands.** The page, copy and all headings are server-rendered HTML (fast first paint, readable without JS, indexable). `framer-motion` runs only in islands (hero entrance, showcase parallax, switcher, workflow connector, video frame, reveals) under one `LazyMotion` so the animation code loads after first paint.
- B: one big client component. Simpler to animate, but it ships all copy as JS, delays first paint and hides content without JS. Rejected.
- C: CSS scroll-driven animations only (`animation-timeline`). No JS, but patchy browser support and no shared-layout pill or spring physics. The owner asked for Framer Motion. Rejected.
- D: a separate marketing site (Webflow, Framer sites). Third-party scripts and cookies on our own domain, and the copy leaves the repo. Rejected.

## Page architecture (one scroll, anchored sections)

1. **Header** (sticky, blurs on scroll): owl lockup, anchors (Features, How it works, Demo, Security), `Sign in` (always visible: interpreters testing now arrive here), and "Contact us". Mobile: a compact menu with the same links.
2. **Hero:** headline "Your interpreting business. One place." (the product's own line), one sentence for agencies and one for interpreters, buttons "Explore live demo" and "Talk to us", and the product showcase (below).
3. **Product showcase:** a real screenshot (agency Requests and Staffing board from the demo) in a browser-style frame, with a second, smaller screenshot (interpreter offer or calendar) behind it and floating badges in front: three layers of depth.
4. **Audience switcher** (Agencies | Interpreters): a tablist with a spring pill; each panel has a short promise, four to six feature cards and its own workflow steps.
5. **How it works:** the active audience's steps joined by an animated connector that draws as the visitor scrolls.
6. **Demo video:** the tactile frame, transcript and an "Explore live demo" repeat.
7. **Security and privacy:** six plain statements, each with its source (below), and links to the Privacy Policy and Terms.
8. **FAQ** (native `<details>`), **closing call to action** ("Contact us for agency onboarding", "Explore live demo", "Interpreters: create your account"), **footer**: owner entity, address, `mailto:` and `tel:` from the legal contact, Terms, Privacy, Sign in.

Calls to action and links: Sign in goes to `/login`; "Interpreters: create your account" to `/signup/interpreter`; contact email and phone from the single legal contact constant (extracted so the Privacy Policy and the footer cannot drift); demo from `NEXT_PUBLIC_DEMO_URL`.

## Logged-in vs logged-out `/`

- Logged out: the page. Logged in: the middleware sends them to their workspace, as today (`/` stays an entry page).
- `/?preview=1`: the middleware lets exactly `/` with `preview=1` through. The page then shows an "Open your workspace" button in the header (from the session), and sets `robots: noindex` with `canonical` `/` so a preview link never competes with the real page.
- The page forces the default palette (a `.terp-landing` class re-declaring the tokens) so a signed-in agency with the ASL Professionals theme still sees forest and cream, never purple.

## Motion and interaction spec (Framer Motion 13, already a dependency)

- **Setup:** one `LazyMotion` (async `domMax`, needed for the shared-layout pill) with `m.*` components, inside `MotionConfig reducedMotion="user"`. Spring for every micro-interaction: `{ type: "spring", stiffness: 400, damping: 30 }` (the same feel as the app's existing toggle pills).
- **Hero entrance:** a staggered sequence (80 ms apart; opacity and a 16 px rise) for the eyebrow, the supporting copy, the buttons, the showcase layers and the badges. **The headline is never opacity-gated**: it is the LCP element and must be visible in the server HTML.
- **Product showcase:** `useScroll` on the showcase with `useTransform`: the back card, main frame and badges move at three speeds (about 12, 24 and 36 px over the section) for depth. Off below the `md` breakpoint and under reduced motion.
- **Section reveals:** `whileInView` with `viewport={{ once: true, amount: 0.2 }}`; lists stagger. Hidden-until-seen content is only hidden when JS is running (see "Works without JavaScript").
- **Switcher:** `role="tablist"` with roving tabindex and arrow keys; the selected tab's pill uses `layoutId="audience-pill"`; the panel changes with `AnimatePresence mode="wait"` (a short fade and slide). `#agencies` and `#interpreters` in the address pick the starting tab.
- **Workflow connector:** an SVG line (vertical on phones, horizontal from `md`) whose `pathLength` follows scroll progress through the steps; each step's node lights as the line reaches it.
- **Micro-interactions:** cards `whileHover={{ y: -4 }}`, buttons `whileHover={{ y: -1 }}` and `whileTap={{ scale: 0.98 }}` (hover only fires for real pointers). Focus-visible rings stay.
- **Reduced motion:** nothing travels or scales; reveals are instant; the connector is fully drawn and all nodes lit; no parallax; no looping animation anywhere. State changes (tab, transcript) still happen, only without movement.

## Floating badges (decorative, `aria-hidden`; the same facts are in the text)

The owner's three ideas, reworded so each is true and provable:
- "ODHH Travel-Time Gated" becomes **"ODHH travel-time rules built in"** (shipped: `isTravelTimeEligible`).
- "Zero PHI in Logs" becomes **"PHI scrubbed from server logs"** (`security.md` section 4 and `src/lib/logScrub.ts`). "Zero" is an absolute we cannot prove.
- "INV-0001 Ready" is **not shown as live**: personal invoicing is on the demo only, and migration 0022 is held off production. It appears in the Interpreters tab with a "Coming soon" chip, and the hero badge is replaced by **"Auto sign-out after 30 minutes"** (`security.md` section 5). When 0022 goes live in production, the chip and badge can change.

Each feature in `content.ts` carries `status: "live" | "soon"` so a "Coming soon" chip is a data change, not a rewrite.

## Demo video section

- A tactile frame (spring press, soft shadow, owl-and-cream poster that is OUR image, so nothing is requested from YouTube on page load).
- **No video id set:** a card reading "Demo Walkthrough Coming Soon: Narrated by Christy", a note that captions and a full transcript will come with the video, and the live-demo button. No play button, no iframe.
- **`NEXT_PUBLIC_DEMO_VIDEO_ID` set** (an 11-character YouTube id, validated against `^[A-Za-z0-9_-]{11}$`, anything else is treated as unset so the variable can never inject another address): a play button. Pressing it swaps in `https://www.youtube-nocookie.com/embed/<id>?autoplay=1&rel=0&cc_load_policy=1&playsinline=1` with a `title`, `referrerPolicy="strict-origin-when-cross-origin"` and `allow="autoplay; encrypted-media; picture-in-picture"`. Nothing autoplays on load.
- **Transcript:** a collapsible region (`aria-expanded`, `aria-controls`) under the frame. Its text lives in `content.ts` (`DEMO_TRANSCRIPT`) and is written from Christy's script; until then it is hidden. Captions are uploaded to the video itself by Christy; `cc_load_policy=1` shows them by default.
- **Privacy Policy line (needs Christy and Kari's approval before the variable is set):** under "Technical information": "If you choose to play the demo video on our website, it is delivered by YouTube in its privacy-enhanced mode and loads only after you press play." This is a change to approved legal text, so it is proposed here and ships only with their sign-off; until then the video variable stays unset.

## Security and privacy claims (each in `content.ts` with its source)

| Statement on the page | Source |
|---|---|
| Agency and interpreter workspaces are separate; each agency sees only its own work with an interpreter | `/agencies` page copy, `security.md` section 2 |
| Signed out automatically after 30 minutes of inactivity | `security.md` section 5 |
| Emails to interpreters carry only the time, a generic setting and the format, never PHI | `security.md` section 4 |
| Server logs are scrubbed of record contents | `security.md` section 4, `src/lib/logScrub.ts` |
| Email import uses programmed text-matching rules, not AI; forwarded messages are removed from temporary AWS storage within 7 days | Privacy Policy |
| Hosted on AWS (database, email, file storage) and Vercel | Privacy Policy |

Never stated: "HIPAA compliant", a BAA offer, encryption specifics, uptime or certification claims. A test fails on those words, on "zero PHI", on any dollar price, and on an em-dash.

## Constraints

- **Zero third-party scripts, fonts, trackers, analytics or cookies.** Fonts are Inter through `next/font` (self-hosted, already the app's). Images are in `public/marketing/`, served through `next/image` (AVIF or WebP, explicit width and height, hero `priority`, meaningful alt text). The only third party is the YouTube iframe, and only after a click.
- No new route handler, Server Action, form, table, migration or stored data. `security.md` gets a short section "8. Public marketing page" (no third-party code, no cookies, no forms, video only on click with a validated id, `?preview=1` only skips the signed-in redirect, claims each have a source, and a future CSP must allow `frame-src https://www.youtube-nocookie.com`).
- Headers on `/` only (via `next.config.mjs`): `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`. A site-wide CSP is a separate hardening item (Next's inline scripts need nonces).
- Search: `metadata` (title, description, canonical, Open Graph and Twitter card with a static 1200 by 630 image), `robots.ts` (allow `/`, `/terms`, `/privacy`; disallow the app areas) and `sitemap.ts`.
- Files at most about 300 lines, no `any`, no em-dash in copy, reuse existing brand components (`BrandLockup`, `OwlLogo`, `TerpMascot`) and tokens. New components in `src/components/marketing/`, copy and claims in one reviewable file `src/components/marketing/content.ts`.
- Performance budgets, checked in the build output and a browser run: first-load JS for `/` of about 170 kB gzipped or less, no layout shift (reserved sizes), hero image under 150 kB.

## Accessibility (WCAG 2.2 AA is the bar)

One `h1`; a skip link; landmarks; the tablist's keyboard model; focus order and visible focus; touch targets of at least 44 px; text and focus contrast (forest `#0B3B32` on cream `#F9F8F4` is about 12:1); alt text on screenshots; decorative layers and badges `aria-hidden`; nothing autoplays; captions and a transcript for the video; information never conveyed by motion alone; the page reads in the same order with CSS and JS off.

## Works without JavaScript (and before it loads)

Everything that animates in is visible by default in the server HTML. A `<noscript>` rule and the JS-only attribute `data-motion` make the hidden-until-seen styles apply only when JS is running, so a visitor without JS, a failed script or a crawler sees every heading, card and link. A browser check with JS disabled proves it.

## Screenshots

Captured with the existing headless Chrome setup from the demo deployment (`terpdesk_demo`, fictional data only) at 2x, cropped and converted to AVIF or WebP, with no real name, email or address visible (checked by eye and by a scan of the captured page text for the demo's fictional names). Planned set: the agency Requests and Staffing board, an interpreter's offer or job page, the calendar, and hours review. When the product UI changes, they are re-captured by hand; the capture script stays in the scratchpad, not the repo.

## Testing

Unit and static-render tests: the claim list has a source for every item and none of the forbidden words; the footer contact equals the Privacy Policy's; the page has one `h1`, a skip link, and the expected hrefs (`/login`, `/signup/interpreter`, `/terms`, `/privacy`, `mailto:`, `tel:`); the demo button is absent with the variable unset; the video id validator accepts only 11-character ids and the frame renders no `iframe` before a click; `isLandingPreview` is true only for `/` with `preview=1`; middleware keeps redirecting a signed-in visitor without it; `robots` and `sitemap`; Tailwind covers `src/components/marketing`.
Browser checks (production build on `terpdesk_demo`, 1280, 768 and 390 px): every section renders; no horizontal overflow; the switcher works by mouse and keyboard; the connector draws; with `reducedMotion: "reduce"` nothing moves and all content shows; with JS disabled all content shows; **every network request on load is same-origin**, and after a click on the video (with a test id) the only new host is `www.youtube-nocookie.com`; a signed-in agency with the ASL theme at `/?preview=1` still sees forest and cream and the "Open your workspace" button; a signed-in visitor at `/` is redirected.

## Left to the builder

The exact copy within the rules above (reviewed by Christy and Kari from the live preview), section spacing and illustration details, component split, easing values within the spec, and the OG image artwork.

## Needs the owner, outside the code

Setting `NEXT_PUBLIC_DEMO_URL` on production Vercel; Christy's recording, the YouTube video id, its captions and the transcript; approval of the one-line Privacy Policy addition before the video id is set; copy sign-off by Christy and Kari.
