# Self-hosted Launch Video Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Play the finished 43-second launch film from our own server in the landing page's Demo section (click to play, with sound), replacing the held YouTube embed, with a caption, a transcript and a hero link.

**Architecture:** One versioned MP4 in `public/videos/` described by a `LAUNCH_VIDEO` constant; `DemoVideo` shows the existing poster and play button and, after a click, one native `<video>`; `next.config.mjs` caches `/videos/*` for a year; the YouTube code, its tests and the `NEXT_PUBLIC_DEMO_VIDEO_ID` check are deleted. No new JavaScript, no new dependency.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Tailwind 3, framer-motion (`m.*`, already in the page), node test runner (`npm test`, `renderToStaticMarkup`), `playwright-core` (already a dev dependency) for the headless browser pass.

**Spec:** `docs/superpowers/specs/2026-12-08-self-hosted-launch-video-design.md` (Option A, five answers from the owner, 2026-12-08).

## Global Constraints

- Banned in all new copy: `$`, prices, "HIPAA compliant", "SOC 2", "instant", em dash, guarantee (`content.test.ts` checks every string `content.ts` exports).
- Commit only `public/videos/terpdesk-launch-v1.mp4` (source: `C:\Users\User\Downloads\terpdesk-film\videos\out\launch\final\terpdesk-launch-1080p60.mp4`). The poster stays `public/marketing/demo-poster.webp`.
- First-load JS at most 130 kB (130 kB on `main`). Nothing of the film is requested before the click. No third-party request of any kind.
- Reduced motion: nothing plays until the visitor clicks. Scripts off: the transcript text and a link to the file are in the HTML.
- Do not touch `src/middleware.ts`, `src/app/page.tsx`, `terpdesk_demo`, production, `NEXT_PUBLIC_DEMO_URL`. Files under about 300 lines, no `any`, no new dependency.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Merge and push only on the owner's go-ahead, after the copy sign-off.

## Review Focus

Failure modes the spec implies that no task's own happy-path test would catch (each has its test in the task named):

1. A visitor with scripts off finds the transcript text and a plain link to the film (Task 4, `<noscript>` link; transcript is in the HTML).
2. Replacing the film later under the same name would be served stale for a year; the name must carry a version and match the constant (Task 1).
3. The file must start playing before it is fully downloaded: `moov` before `mdat`, and it must have audio (`mp4a`) and be 43 seconds, so the caption and hero text cannot drift from the file (Task 1, Task 3).
4. After the click the play button disappears; focus must land on the video, not on the page top (Task 7, browser).
5. The caption and transcript must not promise billing: the film says "Hours reviewed before anything is billed" and billing is "Coming soon"; the owner rules on that sentence at sign-off (Task 3, noted in the report).

---

### Task 1: The film file and `LAUNCH_VIDEO`

**Files:**
- Create: `public/videos/terpdesk-launch-v1.mp4` (copied, not re-encoded), `tests/marketing/launchVideo.test.ts`
- Modify: `src/components/marketing/assets.ts`

**Interfaces:**
- Produces: `export const LAUNCH_VIDEO: { readonly src: "/videos/terpdesk-launch-v1.mp4"; readonly width: 1920; readonly height: 1080; readonly seconds: 43 }` (separate from `ASSETS`, whose keys the image tests iterate).

- [ ] **Step 1: Write the failing test** in `tests/marketing/launchVideo.test.ts`. A local helper `boxes(buf: Buffer): { type: string; start: number; size: number }[]` walks the top-level MP4 boxes (4-byte size, 4-byte type; size 1 means an 8-byte size follows). Tests, under `describe("the launch film file")`:
  - `src` matches `/^\/videos\/terpdesk-launch-v\d+\.mp4$/` and the file exists under `public/`.
  - size is more than 1 MB and at most 12 MB.
  - top-level boxes start with `ftyp` and `moov` comes before `mdat` (faststart: it plays before it has fully downloaded).
  - the file contains `avc1` and `mp4a` (H.264 video and AAC audio: this is the version with sound).
  - `mvhd` (inside `moov`, version 0: timescale at box offset 20, duration at 24) gives a length whose `Math.floor` is `LAUNCH_VIDEO.seconds`.
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/launchVideo.test.ts`. Expected: FAIL (no `LAUNCH_VIDEO` export, no file).
- [ ] **Step 3: Copy the file** (`mkdir -p public/videos`, `cp` from the source path above) and **add `LAUNCH_VIDEO`** to `assets.ts` with a one-line comment: a new cut is a new `-vN` name and one changed constant, because `/videos/*` is cached as immutable.
- [ ] **Step 4: Run the test.** Expected: PASS. Record `sha256sum` of the file in the ledger.
- [ ] **Step 5: Commit** `feat(marketing): the launch film as a versioned file` (test, constant, mp4).

### Task 2: A year-long cache for `/videos/*`

**Files:**
- Modify: `next.config.mjs`
- Test: `tests/marketing/launchVideo.test.ts`

**Interfaces:** Consumes the file path from Task 1 (the rule's source is `/videos/:path*`).

- [ ] **Step 1: Failing tests** (`describe("how the film is served")`): `(await import("../../next.config.mjs")).default.headers()` has a rule with `source === "/videos/:path*"` whose headers include `Cache-Control: public, max-age=31536000, immutable` and `X-Content-Type-Options: nosniff`; the `/` rule and the `/open-times/:token*` rule are still there unchanged; `src/middleware.ts` (read as text) has no `"/videos` in its matcher.
- [ ] **Step 2: Run.** Expected: FAIL (no such rule).
- [ ] **Step 3: Add the rule** to the array in `next.config.mjs`, with a one-line comment (the file name carries a version, so it can be cached for good).
- [ ] **Step 4: Run.** Expected: PASS. Also run `node --import tsx --test tests/marketing/seo.test.ts` (its header test must still pass).
- [ ] **Step 5: Commit** `feat(marketing): cache the launch film for a year`.

### Task 3: The words (for sign-off)

**Files:**
- Modify: `src/components/marketing/content.ts` (`DEMO_COPY`, `DEMO_TRANSCRIPT`, `CTA`), `tests/marketing/content.test.ts`

**Interfaces:**
- Consumes: `LAUNCH_VIDEO.seconds` (test only).
- Produces: `DEMO_COPY.caption: string`, `DEMO_COPY.soundNote: string` (replace `soonTitle` and `soonNote`, which are deleted); `CTA.watch: "Watch the 43-second tour"`; `DEMO_TRANSCRIPT: string[]` of exactly four paragraphs.

- [ ] **Step 1: Failing tests** (replace the two old assertions in the "the rest" test; the banned-word tests already cover every exported string):
  - `DEMO_TRANSCRIPT.length === 4` and each paragraph is at least 60 characters.
  - The transcript, joined, contains the film's own on-screen words verbatim: "Job submitted directly or forwarded email?", "Forward the request email.", "You choose who gets the offer.", "Your work, across your agencies.", "Scheduling and dispatch for sign language interpreting agencies and interpreters.", "myterpdesk.com".
  - `DEMO_COPY.caption` and `CTA.watch` both contain `String(LAUNCH_VIDEO.seconds)`.
  - `"soonTitle" in DEMO_COPY` is false.
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/content.test.ts`. Expected: FAIL.
- [ ] **Step 3: Write the copy** (plain words, short sentences; these are drafts for Christy and Kari, quoting the film's captions):
  - `caption`: "A 43-second tour: a forwarded email becomes a draft, your staff choose who gets the offer, and the interpreter answers from the app."
  - `soundNote`: "It plays with sound, and it reads fine without it. The words are written out below."
  - `CTA.watch`: "Watch the 43-second tour".
  - Transcript, one paragraph each: (1) the opening question, "Forward the request email.", "Read with text-matching rules, not AI.", "It lands as a draft. Staff review it first."; (2) "You choose who gets the offer.", "Offers go to the interpreters you pick.", ODHH travel-time rules built in, "Hours reviewed before anything is billed." (flagged for the owner), "Approval records the service. It does not create pay or an invoice."; (3) "Your work, across your agencies.", offers accepted or declined from the app, travel time asked for ODHH in-person jobs, "Accepting books the job. Your agency sees your answers.", the interpreter's own jobs, calendar, prep and CEUs, "Private to you. Agencies never see them."; (4) the end card: the tagline and "myterpdesk.com".
- [ ] **Step 4: Run.** Expected: PASS (`demoVideo.test.ts` is rewritten in Task 4; expect it, and only it, to fail until then).
- [ ] **Step 5: Commit** `feat(marketing): caption, hero link text and transcript for the launch film`.

### Task 4: `DemoVideo` plays the file; the YouTube path goes

**Files:**
- Modify: `src/components/marketing/DemoVideo.tsx`, `src/components/marketing/DemoSection.tsx`, `tests/marketing/demoVideo.test.ts`
- Delete: `src/lib/marketing/video.ts`, `tests/marketing/video.test.ts`

**Interfaces:**
- Consumes: `LAUNCH_VIDEO`, `ASSETS.poster`, `DEMO_COPY`, `DEMO_TRANSCRIPT`.
- Produces: `DemoVideoView({ transcript, playing, onPlay, children })` (no `videoId`) and `DemoVideo({ transcript, children })`; `DemoSection({ demoHref })` unchanged in signature.

- [ ] **Step 1: Rewrite `demoVideo.test.ts`** (failing first). Section HTML (no click): the play button (`<button ... aria-label="Play the demo walkthrough"`), the poster image, `id="demo"`, `DEMO_COPY.caption`, no `<video`, no `<iframe`, no `youtube`, no "Coming Soon", a `<noscript>` holding a link to `LAUNCH_VIDEO.src`, and every transcript paragraph in the HTML inside the collapsed region (`id="demo-transcript"` with `hidden`). Playing view (`DemoVideoView` with `playing: true`): exactly one `<video`, `src` is `LAUNCH_VIDEO.src`, has `controls`, `autoPlay`, `playsInline`, `preload="auto"` and `poster="/marketing/demo-poster.webp"`, is not `muted` and not `loop`, has a `title` or `aria-label` of 8 or more characters, no `<iframe`, and no `src` or `href` starting with `http` anywhere. The live demo button still appears only when `demoHref` is set. Setting `NEXT_PUBLIC_DEMO_VIDEO_ID` changes nothing (same HTML). A last test: `video.ts` does not exist and no file under `src/` mentions `youtube` or `DEMO_VIDEO_ID` (case-insensitive).
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/demoVideo.test.ts`. Expected: FAIL.
- [ ] **Step 3: Rewrite `DemoVideo.tsx`.** Poster and play button always (the button is an `m.button` as now); when `playing`, one `<video>` with the attributes above, absolutely filling the frame, and a ref callback that focuses it on mount (the button it replaces had focus). Under the poster a `<noscript>` with a plain link "Open the film" to `LAUNCH_VIDEO.src`. Under the frame, `DEMO_COPY.caption` and `DEMO_COPY.soundNote` as two short lines (the caption is also the section's accessible description). `DemoSection.tsx`: delete the `parseVideoId` import and `videoId`; pass `DEMO_TRANSCRIPT` as before. Delete `video.ts` and `video.test.ts` with `git rm`.
- [ ] **Step 4: Run** the new test, then `npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(marketing): play the self-hosted launch film; the YouTube embed path is removed`.

### Task 5: The hero link

**Files:**
- Modify: `src/components/marketing/Hero.tsx`, `tests/marketing/hero.test.ts`

**Interfaces:** Consumes `CTA.watch`.

- [ ] **Step 1: Failing test** (in "the calls to action"): with and without `demoHref`, the hero HTML has an `<a>` whose `href` is `#demo` and whose text is `CTA.watch`, with a decorative play icon (`aria-hidden="true"` on the svg), at least 44 px high (`min-h-11`), and it comes after the buttons.
- [ ] **Step 2: Run** `node --import tsx --test tests/marketing/hero.test.ts`. Expected: FAIL.
- [ ] **Step 3: Add the link** after the `CtaButton`s inside the same `Entrance` flex row: a plain `<a>` styled as a text link (forest, semibold, underline on hover, the page's focus ring), with the lucide `Play` icon. No new component; `Hero` stays a server component.
- [ ] **Step 4: Run** `tests/marketing/hero.test.ts` and `tests/marketing/shell.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(marketing): a hero link to the launch film`.

### Task 6: `security.md` and the page checks

**Files:**
- Modify: `security.md` (section 8, line about the one third party and the `frame-src` note on the headers line)

- [ ] **Step 1: Edit.** Replace the "only third party is the demo video: a YouTube iframe..." sentences with: the landing page loads no third party at all; the launch film is our own file (`public/videos/terpdesk-launch-v1.mp4`), requested only after a visitor presses play, cached as immutable under a versioned name; no cookie or stored data. Replace "must allow `frame-src https://www.youtube-nocookie.com`" with "must allow `media-src 'self'`" (and no frame source). Add the `/videos/:path*` headers (`Cache-Control` immutable, `nosniff`) to the headers line.
- [ ] **Step 2: Check** `grep -ri "youtube\|DEMO_VIDEO_ID" src security.md tests` returns nothing live (earlier plans and specs under `docs/` keep their history).
- [ ] **Step 3: Commit** `docs(security): the launch film is first-party`.

### Task 7: Verify on a production build in a headless browser

**Files:** none committed (the browser script lives in the scratchpad).

- [ ] **Step 1: Whole suite and static checks.** `npm test` (all green), `npx tsc --noEmit`, `npm run lint`. Expected: no failures, no type or lint errors. Name any red test in the report, even one you did not cause.
- [ ] **Step 2: Build.** `npm run build`; read the `/` first-load JS. Expected: at most 130 kB. Start `npm run start` on a free port (landing is public; `NEXT_PUBLIC_DEMO_*` unset).
- [ ] **Step 3: Headless Chrome pass** (`playwright-core` with the installed Chrome, at 1440x900 and 390x844), each an explicit pass or fail:
  - Before any click: network log has no request for `/videos/`, no third-party host, no console error; the poster and play button are visible; the hero link scrolls to `#demo` under Lenis and the section heading is not covered by the header.
  - Click the play button: one `<video>` exists, `document.activeElement` is it, it is not muted, `currentTime` advances past 1 s, `readyState` reaches 3 or more; the film request answers 200 or 206 with `Content-Type: video/mp4` and `Cache-Control: public, max-age=31536000, immutable`; a request with `Range: bytes=0-1023` answers 206.
  - Keyboard only: Tab reaches the play button; Enter starts the film; Space then pauses it.
  - Wheel-scroll over the playing video scrolls the page (Lenis not blocked); the video keeps playing.
  - Reduced motion (`reducedMotion: "reduce"`): nothing plays before the click, the click still plays it.
  - Scripts off (`javaScriptEnabled: false`): the transcript paragraphs and the "Open the film" link are in the page, and the link's file loads (200).
  - Transcript button opens and closes; the caption and sound note are readable at 320 px with no horizontal scroll.
  - Signed-in redirect untouched: the existing `page.test.ts` passes and `git diff main -- src/middleware.ts src/app/page.tsx` is empty.
- [ ] **Step 4: Stop the server;** write the results into the ledger.

### Final review and fix pass

- [ ] Run the whole-branch review on the most capable model (`review-package` from `main`'s merge base, the spec, this plan and its Review Focus, the ledger rulings). Re-grade, fix Critical and Important findings in one pass (each test failing first, then green, then the whole suite), ledger the minors. Then **stop and report**, with the copy for sign-off (caption, sound note, hero link, four transcript paragraphs) quoted in full. Do not merge or push.
