# Slice H: shareable open-times links (`0020_availability_share_links.sql`)

Status: **approved by the owner on 2026-12-01, including all five calls below.** Built on `feat/slice-h-share-links`; `0020` is on `terpdesk_demo` only. Production is not touched by this slice until the owner asks.

## What was built differently from the design below

- A booking with unreadable times hides the page, except when every time that can be read on it is more than 48 hours past (approved with the plan as "a time"; tightened after review, so an upcoming booking with a mistyped past date still hides the page), so one old broken record cannot disable a link for good.
- With no weekly hours and links already on, the card says they show no open times "apart from dates you have opened separately", because a date opened on its own still shows.
- The card reads again when availability is saved on the same page, so the weekly-hours message clears at once.

## Intent

An interpreter sends a link to a school, agency or direct client, who sees when the interpreter is open in the next four weeks, without signing in. It is private by design: the viewer learns open times and nothing about why other times are not open. It is the second landing-page slice, after verified sign-up (G).

**Goals:** share open times in one link; up to five links, each revocable alone; nothing about jobs, private time or off hours; reuse what exists (the open-hours calculation, the calendar feed's secret and rate-limit pattern).

**Non-goals:** booking or request buttons, sending the link by email, embedding, a viewer time-zone converter, a custom message, a chosen window length, view analytics beyond "last opened", any agency view of links.

**Anti-goals (a failure even if it works):** a booked time shown as open; a viewer able to tell a job from private time from off hours; a revoked or expired link still answering; a private label leaving the interpreter's own screen.

## Approaches

| Option | Trade-off | |
|---|---|---|
| A. One link | Smallest; sharing again breaks the link already sent, because a secret is shown only once | |
| **B. Up to five labelled links** | A little more table and screen; one recipient can be cut off alone | **Chosen by the owner** |
| C. One link, copyable again | Needs the secret stored recoverably, weaker than `security.md` 3 | |

## Decisions (approved)

1. Option B: at most 5 active links per interpreter, each with a private label.
2. Open windows only, next 4 weeks, in the interpreter's time zone.
3. Expiry 7, 30 (default) or 90 days.
4. The secret is stored only as SHA-256 and shown once. Each link has its own Revoke.
5. The public page shows preferred name, time zone, open windows and expiry date. No contact details, no booking button, no job, setting or place.
6. Weekly hours must be set before a link can be made.
7. Task 1 fixes the clock-change bug in the shared calculation, with tests.
8. `security.md` records the narrow multi-use exception.

## Task 1: the clock-change fix

`summarizeAvailability` (`src/lib/availabilitySummary.ts`) compares weekly hours, which are wall-clock minutes, with commitments measured as minutes elapsed since local midnight. The two differ by an hour after a clock change. Reproduced with made-up data: on 2027-03-14 a 9 to 10 AM booking left 9 AM to 5 PM shown as free; on 2027-11-07 it removed 10 to 11 instead.

Required behaviour, for bookings, busy time, personal jobs and "time already past today":
- A commitment blocks every **wall-clock** minute it touches in the interpreter's zone.
- Where the hour repeats (fall back), a commitment touching it blocks that wall-clock time for both passes, and one spanning the change blocks from the earliest to the latest wall time it covers. When in doubt, a time is not open.
- A window covering midnight to midnight reads "All day" on 23, 24 and 25 hour days.

Tests: ordinary day; 9 to 10 booking on each change day; a commitment across the missing hour and across the repeated hour; an all-day block on each change day; past time today on a change day. The agency's interpreter page uses the same function, so it is fixed too. Other calendar drawings were not audited.

## Data (`0020_availability_share_links.sql`, additive, idempotent)

```
availability_share_links
  id                uuid primary key default gen_random_uuid()
  interpreter_id    uuid not null references interpreters(id) on delete cascade
  label             varchar(60) not null   check (length(btrim(label)) > 0)
  token_hash        text not null unique   check (token_hash ~ '^[0-9a-f]{64}$')
  created_at        timestamptz not null default now()
  expires_at        timestamptz not null   check (expires_at > created_at)
  revoked_at        timestamptz
  last_viewed_at    timestamptz
  window_started_at timestamptz
  window_count      integer not null default 0 check (window_count >= 0)
index (interpreter_id, created_at)
```

- **Active** means not revoked and not expired. Revoked and expired rows are kept and no longer listed.
- The limit of five is enforced by creating inside a transaction that takes a per-interpreter advisory lock (the existing `pg_advisory_xact_lock` pattern), then counts, then inserts.
- Depends only on `interpreters`. It can be applied before or after `0019`.

## Secrets and the public lookup

- Reuse `generateFeedToken` / `hashFeedToken` / the token pattern from `lib/calendarFeed/token.ts` (32 random bytes). A share secret is a different row in a different table, so it never opens the calendar feed, and the feed secret never opens a share page.
- A view is one `UPDATE ... RETURNING` on `token_hash`, only when not revoked and not expired. It counts the hour's window and sets `last_viewed_at`, as `touchFeed` does. Limit: 60 views per link per hour. Link-preview bots count.

## Public page: `/open-times/<secret>`

```
Sam R.
Open times · America/Los_Angeles (PST)
This link expires Jan 5, 2027.

Mon, Dec 7      9:00 AM – 11:00 AM
                1:00 PM – 5:00 PM
Tue, Dec 8      No open times
Wed, Dec 9      9:00 AM – 5:00 PM
...             (28 days from today)
```

- A server page, public (outside the middleware's protected prefixes), works at 390 px.
- **Data rule:** a server function returns only `{ name, zone, expiresAt, days: [{ date, label, tzAbbr, open }] }`. Busy, booked and day-off information never leaves it.
- Open time = weekly hours and dated exceptions, minus accepted bookings on jobs that are not cancelled (the rule Staffing uses), busy blocks and personal jobs. Pending offers do not block. Reads select times only; no label or title column is ever selected.
- A day off, outside hours and fully booked all read "No open times". Today shows only what is left of it. If a row's zone abbreviation differs from the header's, the row shows its own.
- Name: the app's display name (preferred name, otherwise account name).
- Unknown, malformed, revoked, expired, or a database without `0020`: the **identical** "This link is not available" page with status 404.
- Over the limit: "This link has been opened too often. Try again later." with no times.
- **Fails closed:** if any read fails or a booking's time cannot be worked out, the page says it is temporarily unavailable. It never shows a partial calendar. (A missing personal-jobs table means there are none, as elsewhere.)
- Not indexed and no Referer: page metadata plus `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow` set for this path in `next.config.mjs`. Not cached. Views are not logged or audited by the app.

## Interpreter side (Calendar page)

A card, "Share your open times", below the calendar subscription card.

```
Share your open times                                   2 of 5 links
Viewers see: Sam R., your time zone, open times for 4 weeks.
  [ Label (only you see this) ______ ]  (7) (•30) (90 days)  [Create link]

  Northside school     expires Jan 5    last opened Dec 3     [Revoke]
  Interpreting co-op   expires Dec 9    not opened yet        [Revoke]
```

- After creating: the address once, with Copy and the shown-once note.
- Revoke asks to confirm. Five active links: the form is disabled with "Revoke one to make another."
- No weekly hours: no form; "Set your usual weekly hours first." linking to Manage availability on the same page. If hours are removed later, existing links show no open times, and the card says so.
- Label hint: "No client names or patient details."
- States: not set up on this database, not linked to a profile, load error. Controls at least 44 px on a phone.

## Actions and security

- `app/actions/availabilityShare.ts`: `getMyShareLinks`, `createShareLink({ label, days })`, `revokeShareLink({ linkId })`. Each starts with `requireInterpreter()`, validates with Zod, and acts only on the session's interpreter. Revoke is scoped by both ids.
- Audit: `availability_link_created` (`linkId`, `days`) and `availability_link_revoked` (`linkId`). Never a label or secret.
- Text to add under `security.md` 3:
  > **Documented exception: open-times share links (`availability_share_links`).** The recipient reopens the link, so it is not one-time. All required: 256-bit secret shown once and stored only as SHA-256; a required expiry of at most 90 days; revocation per link; at most five active per interpreter; views rate limited in one atomic statement; one identical 404 for unknown, revoked or expired; read only, showing open times and a display name, with no job, setting, place, note or contact detail; no-referrer and noindex.

## Parts

New: the migration, `db/availabilityShareSchema.ts`, `lib/availabilityShare/{store,publicView}.ts`, `lib/validation/availabilityShare.ts`, `app/actions/availabilityShare.ts`, `app/open-times/[token]/{page,not-found}.tsx`, `hooks/useShareLinks.ts`, `components/calendar/interpreter/ShareLinksCard.tsx` (and a row component).
Changed: `lib/availabilitySummary.ts`, the Interpreter Calendar page, `next.config.mjs`, `security.md`.
Every file under 300 lines, no `any`, no em-dashes in copy.

## Proof

- Unit and action tests: Task 1's cases; the view returns only the listed fields, with planted labels and titles never selected or rendered; each blocker removes time; pending offers do not; any failed read gives no times; identical 404 cases; rate limit; five-link cap; expiry choices; ownership on revoke; weekly-hours requirement; audit contents.
- `terpdesk_demo` only: apply `0020` twice; concurrent creates cannot pass five; concurrent views cannot pass sixty.
- Real browser, production build, 1280, 900 and 390 px: create, copy, open signed out, revoke, expired; response status and headers checked; synthetic rows removed.

## Cutover and limits

- Apply `0020` to production only when asked. Code without the table fails closed in both places, so order with the deploy is safe. `scripts/cutover-0014-0019.mjs` (on the slice G branch) does not cover it; extend it once G is on `main`.
- Built on a branch off `main`, separate from G. Both add to `security.md` 3, so expect a small merge conflict.
- Known limits: someone who keeps checking can notice that an open time disappeared; a recipient can forward the link; the address appears in the host's access logs, as other emailed links do.
- Staffing asks for one weekly rule to cover a whole job, while this page (like the agency's interpreter page) joins adjacent hours, so the two can differ for hours entered in pieces.

## Calls made in the draft (confirmed)

1. With no preferred name set, viewers see the account name. The card shows exactly what they will see.
2. A rate-limited view shows a message without times, with status 200 (a Next.js page cannot send 429).
3. Any unreadable data hides all times instead of showing some.
4. Expired links drop off the card.
5. On the fall-back night, a commitment blocks both passes of the repeated hour.

## Left to the builder

Component split, class names, exact helper signatures, and whether the now-unused `minutesInDay` stays.
