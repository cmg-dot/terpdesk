# Landing Screenshots (Phase 40d) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the landing page's hand-drawn device screens with real 2x screenshots of the app (captured from a dedicated invented-people database), framed in CSS MacBook and iPhone bezels, shown in the hero, a two-track CSS marquee and the tour's editorial spotlight rows.

**Architecture:** A `shots` persona of the existing demo seed fills a loopback-only `terpdesk_shots` database; a Playwright script signs in, visits 11 routes, runs pure text checks and saves pre-sized WebP plus a `shots.json` metadata file; server components render the files in `DeviceFrame` frames; the marquee is CSS keyframes with one tiny client pause island.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Tailwind 3, node test runner (`npm test`), `tsx` scripts, `postgres`, new dev dependencies `playwright-core` and `sharp` (never imported by the page).

**Spec:** `docs/superpowers/specs/2026-12-07-landing-screenshots-design.md` (approved at `d42dc7f`). Also builds on `…-landing-polish-design.md` and `…-landing-showcase-design.md`.

## Global Constraints

- Existing palette tokens only; any new device colour is a `--device-*` token declared on `.terp-landing` in `src/app/landing.css` (`tests/marketing/palette.test.ts` requires only that every `:root` token is re-declared there, so extra tokens are fine). The page stays light.
- Banned in page copy: `$`, prices, "HIPAA compliant", "SOC 2", "instant", em-dash, "guarantee", "public link", "straight onto". Billing preparation and personal invoices keep `Coming soon` (`content.ts` `status` is the single switch).
- Files at most about 300 lines, no `any`, no new runtime dependency; the page's only client code is `ParallaxLayer.tsx`, the reveal/entrance helpers already there, and the new `MarqueeControls.tsx`.
- Database `terpdesk_shots` on a loopback host only. Production's database (a remote RDS host) and `terpdesk_demo` are never read or written. The capture build's environment is built explicitly (see Task 4), with `NEXT_PUBLIC_DEMO_MODE` and `NEXT_PUBLIC_BILLING_ENABLED` unset and no production S3 bucket.
- 11 shots: desktop 1440x900 at deviceScaleFactor 2 (`/requests`, `/calendar` Day view, `/interpreters`, `/hours-review`, `/website-requests`); mobile 390x844 at 2 (`/interpreter-home` scrolled to the offers, `/jobs`, `/interpreter-calendar`, `/mileage`, `/my-work` Jobs tab, `/prep`). Never `/billing`, `/my-work/invoices`, settings or profile pages.
- Pages must not show: `$`, "demo", "sandbox", `example.test`, any email outside the one persona domain, any name on the real-names list.
- First-load JS at most 170 kB (129 kB today). Each WebP at most 110 kB. All images have width and height (no layout shift).
- Marquee: top track (five MacBooks) glides left, bottom track (six iPhones) right; pauses on `:hover`, `:focus-within` and a visible button; `prefers-reduced-motion` shows one static swipeable set; with scripts off it still moves by CSS and the button is absent.
- Do NOT set or change `NEXT_PUBLIC_DEMO_URL` or `NEXT_PUBLIC_DEMO_VIDEO_ID`; do not touch `terpdesk_demo` or production; do not merge or push `main`.
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

The input classes and failure modes the spec implies that no task's tests would otherwise reach, most likely first (each has its pinning test named in the owning task):

1. A real name, email or `$` reaches a screenshot through something other than visible body text (the signed-in name in the header, an `aria-label`, a `title`, an input value, the tab title). Pinned in Task 3 (`gatherText` includes attributes) and Task 4.
2. The capture build or seed runs against the wrong database or bucket (the repo's `.env` holds the production `DATABASE_URL` and bucket). Pinned in Tasks 1 and 4 (`serverEnvFor` builds the environment from a whitelist; guard rejects non-loopback hosts and the production URL).
3. A route silently renders a login page, an error or an empty state (session not accepted, seed too thin), and a good-looking but wrong image is saved. Pinned in Task 4 (final URL path must equal the route; checks refuse error and empty text; minimum amount of text).
4. The marquee loop jumps or the duplicate set is reachable by keyboard or screen readers. Pinned in Task 7 (keyframes end at -50% with padding-based gaps; the second set is `aria-hidden` and `inert`).
5. A screenshot is missing, stale or replaced by an oversized or mismatched file, undetected. Pinned in Task 5 (`tests/shots/files.test.ts`: every file exists, matches `shots.json` and the manifest sizes, under the cap, total under 1.1 MB).

---

### Task 1: The shots guard and persona switch

**Files:**
- Modify: `scripts/demo/guard.ts`
- Create: `tests/shots/guard.test.ts`

**Interfaces:**
- Consumes: the existing `demoTargetFromEnv(env)` and `assertConnectedToDemo(sql, target)` (unchanged behaviour; no existing tests cover them, so Task 1 pins the demo rules as well).
- Produces:
  - `export type SeedPersona = "demo" | "shots"`
  - `export interface SeedTarget extends DemoTarget { persona: SeedPersona }`
  - `export function seedTargetFromEnv(env: NodeJS.ProcessEnv): SeedTarget` (reads `SEED_PERSONA`, default `"demo"`; `"demo"` delegates to `demoTargetFromEnv`; `"shots"` requires `SHOTS_CONFIRM === "yes"`, `SHOTS_DATABASE_URL` set, the database named exactly `terpdesk_shots`, a hostname in `localhost`, `127.0.0.1`, `::1`, `[::1]`, and not the same host, port and database as `DATABASE_URL`; never reads any `DEMO_*` variable; any other persona value throws)
  - `export const isLoopbackHost: (hostname: string) => boolean`
  - `export async function assertConnectedToSeedTarget(sql: Sql, target: SeedTarget): Promise<void>` (the same `current_database()` check, message names the database)

- [ ] **Step 1: Write the failing tests** in `tests/shots/guard.test.ts` (names and assertions): `demo persona keeps its rules` (no confirm throws; wrong name throws; a name without "demo" throws; same as `DATABASE_URL` throws; valid passes); `shots persona refuses without SHOTS_CONFIRM=yes`; `shots persona refuses a missing SHOTS_DATABASE_URL`; `shots persona refuses a name other than terpdesk_shots` (including `terpdesk_demo` and `postgres`); `shots persona refuses a remote host` (a `*.rds.amazonaws.com` host throws, message does not contain the password); `shots persona accepts localhost, 127.0.0.1 and [::1]`; `shots persona refuses when it equals DATABASE_URL`; `shots persona ignores DEMO_DATABASE_URL`; `an unknown persona throws`; `assertConnectedToSeedTarget throws when current_database() differs` (fake `sql` tagged-template returning `[{ db: "other" }]`).
- [ ] **Step 2: Run** `node --import tsx --test tests/shots/guard.test.ts`. Expected: FAIL (`seedTargetFromEnv` is not exported).
- [ ] **Step 3: Implement** the interfaces above in `scripts/demo/guard.ts`, parsing with the file's existing `parse`, `databaseOf` and `portOf`. Keep `demoTargetFromEnv` and `assertConnectedToDemo` as they are.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shots): the seed guard knows a loopback-only shots persona` (tests and guard).

### Task 2: The shots persona and its extra content, wired into the seed

**Files:**
- Create: `src/lib/marketing/realNames.ts`, `scripts/demo/personas.ts`, `scripts/demo/shotsExtras.ts`, `tests/shots/persona.test.ts`
- Modify: `scripts/seed-demo-agency.ts`, `package.json` (script `"seed:shots": "SEED_PERSONA=shots tsx scripts/seed-demo-agency.ts"`; on Windows the executor sets the variable in the shell instead), `tests/marketing/showcaseData.test.ts` (import the leak list from `realNames.ts` instead of its own copy, behaviour unchanged)

**Interfaces:**
- Consumes: Task 1's `seedTargetFromEnv`, `assertConnectedToSeedTarget`, `SeedTarget`; `demoInterpreters`, `DEMO_CLIENTS`, `buildPeopleRows`, `buildJobRows`, `demoJobs`, `DemoInterpreter`, `InterpreterKey` from `scripts/demo/*`; the schema tables `interpreterPersonalJobs`, `interpreterExpenses`, `renewalCycles`, `ceuEntries`, `interpreterGlossaryTerms`, `requests`.
- Produces:
  - `src/lib/marketing/realNames.ts`: `export const REAL_NAMES: readonly string[]` (the names the landing leak test already holds, plus every name in `scripts/demo/fixtures.ts` `demoInterpreters` for the demo persona and the demo admin name) and `export const REAL_EMAIL_FRAGMENTS: readonly string[]` (`"createmygraphicsva"`, `"gmail"`, `"myterpdesk"`, `"example.test"`).
  - `scripts/demo/personas.ts`: `export const SHOTS_EMAIL_DOMAIN = "riverbend-terps.example"`; `export const SHOTS_ADMIN: { email: string; name: string }` (name `"Evergreen Admin"`); `export function shotsInterpreters(): DemoInterpreter[]` (eight, same `InterpreterKey`s as the demo so `demoJobs` works unchanged, invented names, certifications and cities, all emails `<first>.<last>@riverbend-terps.example` (the design said "empty where the schema allows", but `interpreters.email` and `users.email` are `NOT NULL`, so every persona has an address on the one invented domain; record this as a ruling), `login: true` only for the keys `christy` (the invented "Morgan Vale", the signed-in interpreter) and `ralph`).
  - `scripts/demo/shotsExtras.ts`: `export interface ShotsExtras { websiteRequests: InsertRequest[]; personalJobs: ...[]; expenses: ...[]; cycles: ...[]; ceuEntries: ...[]; glossary: ...[] }` and `export function buildShotsExtras(p: { now: Date; interpreterId: string; clientNames: string[] }): ShotsExtras` (pure apart from ids). Content: at least two website requests (`data.source.channel === PUBLIC_INTAKE_CHANNEL`, status draft, shaped as `src/lib/websiteRequests.ts` reads them, organization from the invented clients, requested times inside the next two weeks); for the signed-in interpreter two personal jobs in the last 30 days (one with miles and a round trip), one expense, one renewal cycle with two CEU entries, two glossary terms. No personal data, `$` is only in the stored expense cents.

- [ ] **Step 1: Write the failing tests** in `tests/shots/persona.test.ts`: `persona names are not on the real-names list` (every `shotsInterpreters()` name and `SHOTS_ADMIN.name` absent from `REAL_NAMES`, compared case-insensitively); `persona uses only the one email domain` (every email, including the admin, ends with `@riverbend-terps.example`, none contains a `REAL_EMAIL_FRAGMENTS` item); `persona strings never say demo or sandbox` (JSON of both functions); `persona keeps the demo keys` (same eight `InterpreterKey`s as `demoInterpreters`); `exactly two sign in, and the first is Morgan Vale`; `buildShotsExtras makes at least two website requests that the Website requests page would read` (channel equals `PUBLIC_INTAKE_CHANNEL`, status draft, `data` has a requested start in the future); `extras for the signed-in interpreter cover My work, Mileage and Prep` (counts: ≥2 personal jobs, ≥1 expense, ≥1 cycle, ≥2 CEU entries, ≥2 glossary terms; every row's `interpreterId` equals the argument).
- [ ] **Step 2: Run** `node --import tsx --test tests/shots/persona.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** `realNames.ts`, `personas.ts`, `shotsExtras.ts` per the interfaces; read the schema files (`src/db/personalJobsSchema.ts`, `expenseSchema.ts`, `ceuSchema.ts`, `glossarySchema.ts`) and `src/lib/websiteRequests.ts` for exact columns and the stored request shape.
- [ ] **Step 4: Run** the persona test and `tests/marketing/showcaseData.test.ts`. Expected: PASS.
- [ ] **Step 5: Wire the seed.** In `scripts/seed-demo-agency.ts` call `seedTargetFromEnv(process.env)` instead of `demoTargetFromEnv`, and `assertConnectedToSeedTarget`; when `target.persona === "shots"`: use `shotsInterpreters()` and `SHOTS_ADMIN`, take the password from `SHOTS_PASSWORD` (required, at least 10 characters, no default), skip the signature-picture uploads and drop `onsiteSignoff` from every `hoursSubmissions` entry (so no S3 write and no broken image), and insert `buildShotsExtras` rows in the same transaction (website requests with the other requests, the rest with their tables). The demo persona's behaviour, defaults and output stay exactly as before. Keep the file under about 300 lines (move persona selection into a small helper in `personas.ts` if needed).
- [ ] **Step 6: Run** `npx tsc --noEmit` and `npm test`. Expected: clean and all green.
- [ ] **Step 7: Commit** `feat(shots): an invented-people persona for the seed, with website requests and standalone work`.

### Task 3: Capture checks, the manifest and the metadata reader

**Files:**
- Create: `src/lib/marketing/captureChecks.ts`, `src/components/marketing/shotsManifest.ts`, `src/components/marketing/shots.ts`, `tests/shots/checks.test.ts`, `tests/shots/manifest.test.ts`

**Interfaces:**
- Consumes: Task 2's `REAL_NAMES`, `REAL_EMAIL_FRAGMENTS`.
- Produces:
  - `captureChecks.ts`: `export interface Violation { rule: string; match: string }`; `export const MIN_TEXT_CHARS = 400`; `export function gatherText(parts: { bodyText: string; title: string; attributes: string[] }): string` (joins everything with newlines; `attributes` holds every `alt`, `title`, `aria-label`, `placeholder` and input value the runner finds); `export function checkCapture(text: string, personaDomain: string): Violation[]` with rules `dollar` (`$`), `demo-word` (`\b(demo|sandbox)\b`, case-insensitive), `foreign-email` (any email whose domain is not `personaDomain`, including `example.test`), `real-name` (any `REAL_NAMES` entry, case-insensitive), `real-email-fragment`, `error-page` (`/something went wrong|application error|try again later|this page could not be found|404/i`), `empty-page` (fewer than `MIN_TEXT_CHARS` characters).
  - `shotsManifest.ts`: `export type ShotId = "desk-requests" | "desk-calendar" | "desk-interpreters" | "desk-hours" | "desk-website" | "mob-home" | "mob-jobs" | "mob-calendar" | "mob-mileage" | "mob-work" | "mob-prep"`; `export interface ShotSpec { id: ShotId; route: string; role: "agency" | "interpreter"; device: "macbook" | "iphone"; viewport: { width: number; height: number }; waitFor: string; scrollTo?: string; outWidth: number; alt: string }`; `export const SHOTS: readonly ShotSpec[]` (the 11 routes in Global Constraints; desktop `outWidth` 1100, mobile 780; `desk-calendar` route `/calendar?view=day` or whatever the calendar page's real Day parameter is (read `src/app/(dashboard)/calendar/page.tsx`); `mob-home` has `scrollTo` a selector for the "Your offers" card; `alt` is authored, 40 to 250 characters, names no person); `export const FORBIDDEN_ROUTES: readonly string[]` (`/billing`, `/my-work/invoices`, `/interpreter-settings`, `/profile`, `/settings`); `export const MAX_SHOT_BYTES = 110_000`.
  - `shots.ts`: `export interface Shot { id: ShotId; src: string; width: number; height: number; alt: string; device: "macbook" | "iphone" }`; `export function shot(id: ShotId): Shot` and `export const SHOT_LIST: readonly Shot[]`, read from `public/marketing/shots/shots.json` (`resolveJsonModule` is on); `shots.json` is `{ capturedAt: string; shots: { id, file, width, height, bytes, text }[] }` (the page-side `Shot` takes `src` = `/marketing/shots/<file>`, `alt` from the manifest, never from `text`).

- [ ] **Step 1: Write the failing tests.** `checks.test.ts`: one test per rule with a minimal bad input and a clean sample (≥400 characters of invented text with persona-domain emails) that returns `[]`; `an email in an attribute is caught` (`gatherText` with `attributes: ["ralph@example.test"]` makes `checkCapture` report `foreign-email`); `a name in the tab title is caught`; `a name inside a longer word-boundary is still caught case-insensitively`. `manifest.test.ts`: `has the 11 agreed ids, routes and viewports` (deep-equal on id, route, viewport); `uses no forbidden route` (no `route` starts with a `FORBIDDEN_ROUTES` entry); `every alt is 40 to 250 characters and names no one on the real-names list`; `desktop shots are macbook at 1440 by 900, mobile are iphone at 390 by 844`. The tests about the generated files (existence, size, `shots.json` contents) belong to Task 5, after the files exist.
- [ ] **Step 2: Run** `node --import tsx --test tests/shots/checks.test.ts tests/shots/manifest.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** `captureChecks.ts`, `shotsManifest.ts`, `shots.ts` (the reader may throw a clear error naming the missing JSON until Task 5 produces it; nothing imports it before then).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shots): capture checks and the 11-shot manifest`.

### Task 4: The local database bootstrap and the capture script

**Files:**
- Create: `scripts/marketing/serverEnv.ts`, `scripts/marketing/capture.ts`, `scripts/marketing/shotsDb.ts`, `scripts/marketing-shots.mts`, `scripts/shots-db.mts`, `tests/shots/serverEnv.test.ts`
- Modify: `package.json` (dev dependencies `playwright-core`, `sharp`; scripts `"shots:db": "tsx scripts/shots-db.mts"`, `"shots": "tsx scripts/marketing-shots.mts"`), `.gitignore` (add `.shots-contact/`)

**Interfaces:**
- Consumes: Task 1 (`seedTargetFromEnv`, `isLoopbackHost`), Task 3 (`SHOTS`, `gatherText`, `checkCapture`, `SHOTS_EMAIL_DOMAIN` from Task 2).
- Produces:
  - `serverEnv.ts`: `export function serverEnvFor(p: { shotsUrl: string; authSecret: string; port: number; base: NodeJS.ProcessEnv }): NodeJS.ProcessEnv` builds the child's environment from a whitelist (`PATH`, `SystemRoot`, `TEMP`, `NODE_ENV=production`, `PORT`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL=http://localhost:<port>`, `DATABASE_URL` = the shots URL, `NEXT_TELEMETRY_DISABLED=1`); everything else, including every `NEXT_PUBLIC_*`, `AWS_*`, `DEMO_*`, `STRIPE_*` and the repo's real `DATABASE_URL`, is dropped. Throws if `shotsUrl` is not a loopback host.
  - `shotsDb.ts`: `export async function createShotsDatabase(adminUrl: string, shotsUrl: string): Promise<void>` (loopback only; `CREATE DATABASE terpdesk_shots` if absent; applies `src/db/migrations/0000_familiar_vulture.sql` split on `--> statement-breakpoint`, then `src/db/migrations/manual/0001_*.sql` … `0022_*.sql` in numeric order, each with `sql.unsafe`).
  - `capture.ts`: `export async function runCapture(opts: { baseUrl: string; password: string; outDir: string; contactDir: string }): Promise<void>`: launches Chrome (`channel: "chrome"`), for each role signs in through the real sign-in form (`/login/agency` or `/login/interpreter`, the admin or `morgan.vale@riverbend-terps.example` and `SHOTS_PASSWORD`), then for each `SHOTS` entry opens a context with the shot's viewport and `deviceScaleFactor: 2`, goes to the route, requires `page.url()` path equal to the route's path, waits for `waitFor`, scrolls to `scrollTo`, runs `gatherText` + `checkCapture` (a violation prints the shot id, rule and match, writes nothing for that shot and fails the run at the end), screenshots, resizes with `sharp` to `outWidth` as WebP (quality stepped down until at most `MAX_SHOT_BYTES`), writes `public/marketing/shots/<id>.webp` and `shots.json` (with `capturedAt`), and a contact sheet HTML into `contactDir`.
  - `marketing-shots.mts`: reads `SHOTS_DATABASE_URL`, `SHOTS_PASSWORD`, `SHOTS_CONFIRM`; calls `seedTargetFromEnv({ ...process.env, SEED_PERSONA: "shots" })`; connects itself and asserts `current_database()` is `terpdesk_shots`; runs `next build` then `next start` as child processes with `serverEnvFor` (cwd the repo); waits for the port; runs `runCapture`; stops the server in a `finally`.
  - `shots-db.mts`: reads `SHOTS_ADMIN_URL` (loopback, maintenance database) and `SHOTS_DATABASE_URL`; calls `createShotsDatabase`.

- [ ] **Step 1: Prerequisite check (stop and ask if unmet).** Creating a database is a side effect outside this worktree. Confirm with the owner's environment that a local Postgres accepts `SHOTS_ADMIN_URL` (a loopback URL for the maintenance database) and that `SHOTS_DATABASE_URL`, `SHOTS_PASSWORD` and `SHOTS_CONFIRM=yes` are set in the shell. If they are not, stop and ask for them; do not guess credentials, do not use the production URL.
- [ ] **Step 2: Write the failing tests** `tests/shots/serverEnv.test.ts`: `keeps only the whitelist` (a base with `DATABASE_URL` set to a production-looking URL, `AWS_S3_BUCKET_NAME`, `NEXT_PUBLIC_DEMO_MODE=true`, `NEXT_PUBLIC_BILLING_ENABLED=true`, `NEXT_PUBLIC_DEMO_URL`, `STRIPE_SECRET_KEY` yields an environment with none of those keys and `DATABASE_URL` equal to the shots URL); `sets production mode and the port`; `refuses a remote shots URL`; `has no NEXT_PUBLIC_ key at all`. Add a second test in the same file: `createShotsDatabase` rejects a non-loopback admin URL before connecting (call it with a remote URL and assert it rejects with a message that does not contain the password).
- [ ] **Step 3: Run** `node --import tsx --test tests/shots/serverEnv.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement** `serverEnv.ts` and `shotsDb.ts`; run the test again. Expected: PASS.
- [ ] **Step 5: Install** `npm i -D playwright-core sharp`; implement `capture.ts`, `marketing-shots.mts`, `shots-db.mts`; add the scripts and the `.gitignore` line. Run `npx tsc --noEmit`. Expected: clean.
- [ ] **Step 6: Create and fill the database** (after Step 1 is satisfied): `npm run shots:db`, then `SEED_PERSONA=shots npx tsx scripts/seed-demo-agency.ts`. Expected: `Target: database "terpdesk_shots" on localhost`, then `Seeded "terpdesk_shots": users=…, requests=…`. If a table is missing, add the missing migration to `createShotsDatabase`'s ordered list and record a ruling.
- [ ] **Step 7: Commit** `feat(shots): the capture script, the environment whitelist and the local database bootstrap` (not the generated images).

### Task 5: Capture the 11 screenshots

**Files:**
- Create (generated): `public/marketing/shots/*.webp`, `public/marketing/shots/shots.json`
- Create: `tests/shots/files.test.ts`
- Modify: seed content or manifest selectors only if a route fails its checks (record each as a ruling)

**Interfaces:**
- Consumes: Tasks 2 to 4. Produces: the 11 files and `shots.json` that Tasks 6 to 9 import through `shot(id)`.

- [ ] **Step 1: Write the failing test** `tests/shots/files.test.ts`: `every shot file exists, is within MAX_SHOT_BYTES, matches the width and height in shots.json and the manifest's outWidth` (read the WebP header as `tests/marketing/assets.test.ts` does for the VP8X layout, or VP8/VP8L if sharp writes those: handle all three); `shots.json has text for every shot and none of it fails checkCapture`; `the 11 ids in shots.json are exactly the manifest's`; `the total size is at most 1.1 MB`; `no shot id or route is forbidden`.
- [ ] **Step 2: Run** it. Expected: FAIL (no files).
- [ ] **Step 3: Run** `npm run shots`. Expected: build succeeds, 11 shots saved, no violations. A violation (for example a `$` on `/mileage` or `/my-work`) is fixed by changing seed content or the view being captured (for example the Jobs tab), never by editing the page text in the browser; if no clean view exists, drop that shot's `$` source by choosing the nearest non-money view and record a ruling.
- [ ] **Step 4: Look at the contact sheet** (`.shots-contact/index.html`, git-ignored) in a real browser at least once: every shot shows real content, no error, no login page, no real name; note the findings in the ledger. Re-run Step 2: PASS.
- [ ] **Step 5: Commit** `feat(shots): 11 real screenshots from the invented-people database` (images, `shots.json`, test).

### Task 6: The MacBook and iPhone frames

**Files:**
- Modify: `src/components/marketing/device/DeviceFrame.tsx`, `src/app/landing.css`
- Create: `src/components/marketing/device/ShotFrame.tsx`, `tests/marketing/frames.test.ts`

**Interfaces:**
- Consumes: Task 3's `shot(id)`, `ShotId`.
- Produces:
  - `DeviceFrame.tsx`: `export type DeviceKind = "macbook" | "iphone"`; `export function DeviceFrame({ kind, children, className }: { kind: DeviceKind; children: ReactNode; className?: string }): JSX.Element` (a server component: MacBook = dark lid with a camera dot, a screen area with `aspect-ratio: 1440 / 900`, a hinge and a metal base with a thumb notch; iPhone = dark titanium outer rail, bezel, Dynamic Island, home indicator, screen area `aspect-ratio: 390 / 844`; root carries `data-device="macbook"` or `"iphone"`; no `aria-hidden` on the frame itself).
  - `landing.css`: tokens `--device-bezel`, `--device-metal`, `--device-metal-edge`, `--device-titanium`, `--device-glow` on `.terp-landing`.
  - `ShotFrame.tsx`: `export function ShotFrame({ id, priority = false, sizes, className }: { id: ShotId; priority?: boolean; sizes?: string; className?: string }): JSX.Element` (renders `DeviceFrame` for the shot's device around `next/image` with `unoptimized`, the shot's `src`, `width`, `height` and `alt`, `loading` lazy unless `priority`).

- [ ] **Step 1: Write the failing tests** `tests/marketing/frames.test.ts` (render with `renderToStaticMarkup`): `the MacBook frame has a lid, a camera, a screen at 1440 to 900 and a base`; `the iPhone frame has a rail, a bezel, an island and a home indicator and a screen at 390 to 844`; `ShotFrame renders the real image with alt text, width, height and lazy loading` (and `priority` drops lazy and sets `fetchpriority="high"`); `the device colours are tokens declared on .terp-landing, with no raw hex in the frame files`; `the frames are server markup` (no `"use client"`, framer-motion or hook in `device/`).
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/frames.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the frames, tokens and `ShotFrame`. The old `browser`, `tablet`, `phone` kinds and `SCREEN_EM_WIDTH`, `screenScale`, `SCREEN_ROOT` are removed in Task 8, once nothing uses them: in this task keep them so the build stays green, and add the new kinds beside them.
- [ ] **Step 4: Run** the new test and `npx tsc --noEmit`. Expected: PASS and clean.
- [ ] **Step 5: Commit** `feat(marketing): MacBook and iPhone frames and the screenshot frame`.

### Task 7: The two-track marquee gallery

**Files:**
- Create: `src/components/marketing/GalleryBand.tsx`, `src/components/marketing/MarqueeControls.tsx`, `src/components/marketing/EditorialHeading.tsx`, `tests/marketing/gallery.test.ts`
- Modify: `src/app/landing.css` (marquee rules), `src/components/marketing/content.ts` (`GALLERY`), `src/components/marketing/LandingPage.tsx` (render `<GalleryBand />` after `<Hero />`, before `<ProductTour />`), `tests/marketing/sections.test.ts` and `tests/marketing/tour.test.ts` only for the new section's order and heading count (one more `h2`: the gallery's)

**Interfaces:**
- Consumes: `ShotFrame`, `SHOT_LIST`/`shot`.
- Produces:
  - `content.ts`: `export const GALLERY: { heading: [string, string]; caption: string; pause: string; play: string }` (heading pair bold then light, claims-safe: for example `["Every screen,", "one workspace."]`; caption says the pictures are real screens with invented people).
  - `EditorialHeading.tsx`: `export function EditorialHeading({ as: Tag, id, bold, light, className }: { as: "h2" | "h3"; id?: string; bold: string; light: string; className?: string }): JSX.Element` (`<Tag><span class="font-bold">{bold}</span> <span class="font-light">{light}</span></Tag>`).
  - `MarqueeControls.tsx` (`"use client"`): `export function MarqueeControls({ targetId, pause, play }: { targetId: string; pause: string; play: string }): JSX.Element | null` (renders nothing until `useArmed()`; a `<button type="button" aria-pressed>` that toggles `data-paused` on the element with `targetId`; minimum 44px target).
  - `GalleryBand.tsx` (server): a `<section aria-labelledby="gallery-title" id="gallery">` with the `EditorialHeading` (`h2`), the controls, and two rows. Each row is `<div class="marquee" data-direction="left|right">` holding `<ul class="marquee-track">` with the set twice: the second `<ul>` set is `aria-hidden="true"` and `inert`. Items have fixed widths (MacBook 440px, iPhone 200px) with the gap as right padding inside the item, so the track is exactly two equal halves. Top row: `desk-requests`, `desk-calendar`, `desk-interpreters`, `desk-hours`, `desk-website`. Bottom row: `mob-home`, `mob-jobs`, `mob-calendar`, `mob-mileage`, `mob-work`, `mob-prep` (6 items). The band's height is reserved by the frames' aspect ratios.
  - `landing.css`: `@keyframes marquee-left` (`translateX(0)` to `translateX(-50%)`) and `marquee-right` (`-50%` to `0`), `.marquee-track` (about 70s linear infinite; each row its own `--marquee-s`), pause rules `.marquee:hover .marquee-track, .marquee:focus-within .marquee-track, [data-paused="true"] .marquee-track { animation-play-state: paused }`, edge fade by `mask-image`, and `@media (prefers-reduced-motion: reduce)` that sets `animation: none`, hides the second set, turns the row into `overflow-x: auto` with `scroll-snap-type`, and hides the controls.

- [ ] **Step 1: Write the failing tests** `tests/marketing/gallery.test.ts`: `has one h2 with a bold and a light part, and sits between the hero and the tour`; `top row has the five MacBook shots in order and the bottom the six iPhone shots in order`; `each track holds its set twice and the second set is aria-hidden and inert`; `items carry fixed widths and the gap is padding, so the keyframes can end at -50%` (CSS contains both keyframes ending/starting at `-50%` and no `gap:` on `.marquee-track`); `left track runs marquee-left and right track marquee-right`; `pauses on hover, focus-within and data-paused`; `has a reduced-motion rule that stops the animation, hides the copy and allows scrolling`; `the pause button is the only client code and renders nothing before hydration` (render `MarqueeControls` with `renderToStaticMarkup`: empty string; and `GalleryBand` HTML has no `<button`); `the images have width and height and lazy loading`; `the palette lock still passes` (run the palette test's scan indirectly by not adding any class it flags; the executor runs `tests/marketing/palette.test.ts`).
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/gallery.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the components, CSS, content and the page wiring.
- [ ] **Step 4: Run** the gallery, sections, palette and page tests, then `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): a two-track device gallery with pause and reduced-motion fallback`.

### Task 8: The hero, two devices

**Files:**
- Modify: `src/components/marketing/ProductShowcase.tsx`, `src/components/marketing/showcaseGeometry.ts`, `src/components/marketing/device/DeviceFrame.tsx` (remove the old kinds and em helpers), `tests/marketing/geometry.test.ts`, `tests/marketing/hero.test.ts`
- Delete: `src/components/marketing/device/RequestsScreen.tsx`, `CalendarDayScreen.tsx`, `PhoneHomeScreen.tsx`, `tests/marketing/phone.test.ts`, `tests/marketing/screens.test.ts` (move its "no use client, framer-motion or hook in device/ or tour/" assertion into `frames.test.ts` for `device/`; the tour half moves in Task 9)

**Interfaces:**
- Consumes: `ShotFrame`; `ParallaxStage`, `ParallaxLayer` (unchanged); `BADGES`.
- Produces: `showcaseGeometry.ts` exports `STAGE_W = 1000`, `STAGE_H`, `export type DeviceName = "macbook" | "phone"`, `DEVICES: Record<DeviceName, { box: Box; layer: Layer }>` (indicative boxes: macbook `{ x: 20, y: 120, w: 640, h: 440 }`, phone `{ x: 710, y: 40, w: 270, h: 580 }`, tuned under the test), `intersection`, `shifted`, `worstCaseOverlaps()` (now expected to return an empty list). `DESKTOP_SAFE`, `PHONE_DESIGN_W`, `PHONE_BORDER`, `STAGE_AREA_AT_1280` are removed. `ProductShowcase` renders the badge row, a MacBook (`desk-requests`, `priority`) and an iPhone (`mob-home`, `priority`) on the `--forest-deep` stage with the caption line "Real screens with invented people." (claims-safe) and an `sr-only` figcaption.

- [ ] **Step 1: Write the failing tests.** `geometry.test.ts`: `the two devices never overlap at any parallax extreme` (`worstCaseOverlaps()` is `[]`); `keeps both inside the stage at every extreme`; `the phone box keeps a real iPhone shape (1.9 to 2.3 tall for every 1 wide)`; `the MacBook box matches its frame's shape` (width over height within 5% of the frame's 1440:900 screen plus base). `hero.test.ts`: `has a MacBook and an iPhone once each, real images, no drawn screen`; `the hero images load with priority and have width and height and alt text`; `the stage places the devices side by side only from 1280px and stacks below` (keep the existing slot assertions for `macbook` and `phone`); remove the tablet assertions; keep the headline, CTA and forest-deep assertions.
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/geometry.test.ts tests/marketing/hero.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the geometry and `ProductShowcase` (reuse `place()`, `WIDE` and the `--aspect` variable approach), delete the retired files, remove `browser`, `tablet`, `phone`, `SCREEN_EM_WIDTH`, `screenScale`, `SCREEN_ROOT` from `DeviceFrame.tsx`, and fix every import `npx tsc --noEmit` reports (the tour visuals still import from `showcaseData`; Task 9 removes them).
- [ ] **Step 4: Run** the two tests, then `npm test`. Expected: PASS (tour tests that mention retired screens fail until Task 9: if so, run `npm test` after Task 9 instead and ledger it).
- [ ] **Step 5: Commit** `feat(marketing): the hero shows a real Requests board and Home on a MacBook and an iPhone`.

### Task 9: The tour's editorial spotlights, and removing the drawings

**Files:**
- Modify: `src/components/marketing/ProductTour.tsx`, `src/components/marketing/content.ts` (`TourRow.lead`, captions), `src/components/marketing/assets.ts` (remove `roster`), `src/components/marketing/showcaseData.ts` (keep only `INTAKE` and `ROSTER_RULE`), `src/components/marketing/tour/IntakeVisual.tsx` and `RosterRulesVisual.tsx` (the rule card only; no screenshot, callout or `ROSTER_CALLOUT`), `tests/marketing/tour.test.ts`, `tests/marketing/assets.test.ts`, `tests/marketing/showcaseData.test.ts`, `src/app/landing.css` if needed
- Delete: `src/components/marketing/tour/HoursReviewVisual.tsx`, `WebsiteOpenTimesVisual.tsx`, `StandaloneVisual.tsx`, `src/components/marketing/showcaseTourData.ts`, `public/marketing/showcase-roster.webp`

**Interfaces:**
- Consumes: `ShotFrame`, `EditorialHeading`, `TOUR`, `buildTour`.
- Produces: `TourRow` gains `lead: string` (a prefix of `title`; the first words in bold). `ProductTour` renders each row as an editorial row (`EditorialHeading` `h3` with `bold={lead}` and `light` the rest of the title; copy; bullets; a figure): `intake` keeps `IntakeVisual` (drawn, `aria-hidden`); `roster` shows `desk-interpreters` in a MacBook plus the drawn travel-time rule card beneath it; `hours` shows `desk-hours` in a MacBook; `website` shows `desk-website` in a MacBook; `standalone` shows `mob-work` and `mob-mileage` in two iPhones side by side. Captions are updated to say real screens with invented people. Rows alternate sides from 768px as before; images are lazy.

- [ ] **Step 1: Write the failing tests** (rewrite `tests/marketing/tour.test.ts` to the new reality, keeping every behaviour that still holds): five rows in order; each row's `h3` has a bold span with `lead` and a light span (`title.startsWith(lead)`; the text of the `h3` equals the title); copy and bullets present as text; the honest-wording tests unchanged (no "public link", "straight onto", "instant"; billing preparation and personal invoices still `coming soon`); `intake` is drawn and `aria-hidden`; `roster` has `desk-interpreters`, hours `desk-hours`, website `desk-website`, standalone `mob-work` and `mob-mileage`, each as an image with alt text, width, height and lazy loading; the roster row still shows the rule card text from `ROSTER_RULE`; `no use client, framer-motion or hook in tour/`; `no file named in the retired list exists` (the three visuals, `showcaseTourData.ts`, `showcase-roster.webp`). `assets.test.ts`: only `poster` and `og` remain; the real-names check stays. `showcaseData.test.ts`: only the banned-word, leak and no-email checks for `INTAKE` and `ROSTER_RULE`; delete the strict label-grounding and the exemption-list tests that guarded the retired drawings, with a one-line note in the file that the capture checks replaced them.
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/tour.test.ts tests/marketing/assets.test.ts tests/marketing/showcaseData.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the rows and deletions; update `content.ts` leads and captions (leads: "From a forwarded email", "Your roster", "Hours reviewed", "Website requests", "Interpreters can work" with the rest of each existing title as the light part; keep every body, bullet and `Coming soon` string exactly).
- [ ] **Step 4: Run** `npx tsc --noEmit` and the full `npm test`. Expected: clean and all green.
- [ ] **Step 5: Commit** `feat(marketing): editorial spotlight rows with real screenshots; the hand-drawn screens are retired`.

### Task 10: Docs, build budget and browser verification

**Files:**
- Modify: `security.md` (section 8: the drawings are replaced by screenshots from a loopback-only invented-people database; the capture checks; the one client island), `docs/superpowers/specs/2026-12-07-landing-screenshots-design.md` only if a ruling changed the design (add a short "Rulings during build" list)

**Interfaces:** none (verification task).

- [ ] **Step 1: Update `security.md`** section 8 and run `npm test` once more. Expected: all green (record the count).
- [ ] **Step 2: Production build with the budget.** Build against the shots environment (never the repo's default `.env` database): use `serverEnvFor` (or `marketing-shots.mts`'s build step) and read the page's first-load JS. Expected: at most 170 kB for `/`, and no new JavaScript beyond `MarqueeControls`.
- [ ] **Step 3: Browser verification** on the production server (Chrome through `playwright-core`) at 1920, 1280, 1279, 1100, 1024, 768, 390 and 320px: no horizontal scroll; hero devices never overlap at the top, middle and bottom of the parallax; the marquee tracks move (`getComputedStyle` transform changes over 1 s), the top left and the bottom right; they stop on hover, on keyboard focus and on the button (and the button's label flips); with `prefers-reduced-motion` they do not move and the row scrolls sideways; scripts off: the page is complete, the marquee still moves, the button is absent; Dark Mode preview (`/?preview=1` with a Dark Mode session): the page stays light, frames unchanged; every request is same-origin; cumulative layout shift measured with a `PerformanceObserver` is at most 0.02; image bytes transferred on first load noted; every image has alt text; focus order skips the duplicate set. Record the numbers in the ledger.
- [ ] **Step 4: Confirm** `git status` is clean apart from intended files, `NEXT_PUBLIC_DEMO_URL` and `NEXT_PUBLIC_DEMO_VIDEO_ID` are untouched, and `terpdesk_demo` and production were never connected to (the run logs show only `terpdesk_shots`).
- [ ] **Step 5: Commit** `docs(security): landing screenshots and the capture database`; then run the whole-branch review per the executing-plans skill (`MERGE_BASE` = `1af3f95`), fix Critical and Important findings in one pass, stop and report.
