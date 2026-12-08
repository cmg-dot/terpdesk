# Self-hosted launch video on the landing page: design

Date: 2026-12-08. Branch `feat/self-hosted-launch-video` (off `main` at `35d57ca`). Requested by the owner; Option A and five answers confirmed the same day. Builds on `2026-12-07-marketing-landing-design.md` (the Demo section) and `2026-12-07-landing-polish-design.md`; everything not changed here (palette lock, claims rules, motion rules, server-first HTML, `/` redirect rules) stands.

## Intent

The landing page's Demo section says "Coming soon" because its video was meant to be a YouTube embed held behind `NEXT_PUBLIC_DEMO_VIDEO_ID`. The launch film is now finished (43.4 s, 1920x1080, 60 fps, music and interface sounds, no voiceover yet). Play it from our own server: no third party, no cookies, no Privacy Policy change, and no environment variable to flip. When Christy records her voiceover, the film is replaced by a new versioned file.

## Goals, non-goals, anti-goals

- Goals: the Demo section plays the self-hosted film on a click, with sound, in the existing frame; nothing of the film is downloaded before the click; the section has a short factual caption and a working transcript; the hero offers a quiet "Watch the 43-second tour" link to the section; the file is cached for a year under a versioned name; first-load JS does not grow (130 kB today); the YouTube path is deleted.
- Non-goals: a muted preview loop, a hero modal, captions (`<track>`; the film has no speech and its words are on screen), `VideoObject` structured data, a lighter 720p copy, hosting on a CDN or blob store, re-rendering the film.
- Anti-goals: anything that downloads megabytes on page load or on a phone's data plan unasked; autoplay without a click; a video that traps keyboard focus or is unusable with scripts off; claims on the page that the app cannot back; a third-party request of any kind.

## Constraints

- Banned words in all new copy: `$`, prices, "HIPAA compliant", "SOC 2", "instant", em dash, guarantee. `content.test.ts` already checks every string `content.ts` exports.
- Only one binary is committed: `public/videos/terpdesk-launch-v1.mp4` (audio mix, 10.8 MB, faststart). The muted MP4, the WebM and `poster.jpg` stay in `terpdesk-film`. The poster stays `public/marketing/demo-poster.webp` (owl and "A walkthrough of terpDESK").
- Production, `terpdesk_demo`, `NEXT_PUBLIC_DEMO_URL` and the signed-in `/` redirect are not touched. `NEXT_PUBLIC_DEMO_VIDEO_ID` stops meaning anything (it was never set in production).
- Files stay under about 300 lines, no `any`, no new dependency. Reduced motion: nothing moves or plays until the visitor asks. Lenis is unaffected (a native `<video>` and no iframe).
- **The merge is the go-live switch.** Merging to `main` publishes the film and the new caption, so Christy and Kari sign off the copy (below) before the merge.

## Approaches considered

- **A (chosen): click to play in the existing frame.** Poster and play button as today; a click replaces them with a native `<video controls autoPlay playsInline preload="auto">`. Zero video bytes before the click, no new JavaScript beyond the component that already exists.
- B: A plus a muted looping preview when the section scrolls into view. About 9.5 MB when reached, a second file to re-render with every new cut. Deferred.
- C: a hero modal with a native `<dialog>`. Most visible, but focus trapping, more tests and a redundant section. Rejected for now.

## Design

- **File and name.** `public/videos/terpdesk-launch-v1.mp4`. `LAUNCH_VIDEO` in `assets.ts` holds the path, size (1920x1080) and `seconds: 43`. A new film is a new name (`-v2`) and one changed constant; a changed file under an old name would be served stale for a year.
- **Cache.** `next.config.mjs`: `/videos/:path*` gets `Cache-Control: public, max-age=31536000, immutable` and `X-Content-Type-Options: nosniff`. `/videos/` is not in the middleware matcher, so it is public.
- **Frame.** `DemoVideo` loses `videoId`. Before the click: the poster and the play button (always shown now), plus a `<noscript>` link to the file. After: one `<video>` (`src`, `poster`, `controls`, `autoPlay`, `playsInline`, `preload="auto"`, not muted, no loop), focused so keyboard users keep their place. Transcript and children as today.
- **Copy** (all in `content.ts`, for sign-off): `DEMO_COPY.soonTitle` and `soonNote` become `caption` and `soundNote`; `CTA.watch` is the hero link text; `DEMO_TRANSCRIPT` is four paragraphs (the three acts, then the end card) in the film's own on-screen words.
- **Hero.** A text link with a play icon, "Watch the 43-second tour", to `#demo`, after the buttons, whether or not the demo address is set.
- **Deleted.** `src/lib/marketing/video.ts`, `tests/marketing/video.test.ts`, the iframe, the id check, the YouTube text in `security.md` section 8 (replaced by one line: the page loads no third-party anything; the film is our own file, requested only after a click; a future CSP needs `media-src 'self'`).

## What is left to the builder

Class names and spacing of the hero link and the frame, the exact noscript link wording (plain, no em dash), and how the tests read the MP4 header.

## Sign-off needed before the merge

The caption, the hero link text and the four transcript paragraphs. One line to look at closely: the film says "Hours reviewed before anything is billed", and billing preparation is still "Coming soon" on the page; the transcript quotes the film, so the owner decides whether to keep that sentence or soften it.
