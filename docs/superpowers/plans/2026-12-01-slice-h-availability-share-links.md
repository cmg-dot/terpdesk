# Slice H: Open-Times Share Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An interpreter shares up to five labelled, expiring, revocable links that show only their open times for four weeks.

**Architecture:** Reuse `summarizeAvailability` (fixed for clock changes first) and the calendar feed's secret and one-statement rate limit. New code is a small store, a public view that returns open times only, three server actions, one public page and one Calendar card.

**Tech Stack:** Next.js 14.2 App Router, TypeScript, Drizzle/postgres-js, zod 3, date-fns-tz 3, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-01-slice-h-availability-share-links-design.md`

## Global Constraints

- Branch `feat/slice-h-share-links` (off `main`). Commit per task; **never push** without the owner's approval.
- **Production is never touched.** `.env` `DATABASE_URL` points at production: every script, build and server overrides it to `terpdesk_demo` and refuses unless `current_database() = 'terpdesk_demo'`.
- Test command: `EMAIL_SILENT_MODE=true DATABASE_URL=postgres://nobody:none@127.0.0.1:1/none NEXTAUTH_SECRET=test-secret npm test`.
- Every new file under 300 lines; no `any`; no em-dash (U+2014) in code or copy.
- Brand tokens only, no hex colours in new components: `--forest`, `--ink`, `--sage`, `--tint`, `--tint-ink`, `--banner-edge`, `--canvas`. Card frame: `rounded-2xl border border-gray-200 bg-white p-5 sm:p-6`. Controls `min-h-11 sm:min-h-10`.
- Constants: 5 active links; expiry 7, 30 (default), 90 days; label 1 to 60 characters; 28 days shown; 60 views per link per hour.
- Public output holds only name, zone, expiry and open times. No label, title, setting, place, contact, busy, booked or day-off value.
- Never log or audit a secret or a label. Audit details: `linkId` (and `days` on create).
- Reuse: `generateFeedToken`, `hashFeedToken`, `FEED_TOKEN_PATTERN` (`lib/calendarFeed/token.ts`); `isMissingTable`; `personalJobWindowsFor`; `interpreterDisplayName`; `BrandLockup`; `getBaseUrl`; `writeAuditLog`; `requireInterpreter`.
- Tests use `tests/availability/harness.ts`; tests needing transactions set `fake.transaction = (fn) => fn(db)`.

## Refinement of the spec for the owner to check

An unreadable booking time hides the page (approved call 3), **except** when a readable time on that booking is more than 48 hours in the past, so one bad old record cannot disable a link for ever.

## Review Focus

1. Clock-change days, including "time already past today" in the repeated hour: never open when committed or gone. (Task 1)
2. Busy time or a job spanning midnight or several days: every touched day loses it. (Task 1)
3. A booking with unreadable times: upcoming hides the page; clearly old is ignored. (Task 4)
4. Two creates at the same instant, or a double press: never more than five, one request per press. (Tasks 3, 7, 9)
5. An interpreter whose zone is a day ahead of the server (Asia/Tokyo): the first row is their today, and expiry is their date. (Task 4)

---

### Task 1: Clock-change fix in the shared open-hours calculation

**Files:** Modify `src/lib/availabilitySummary.ts`; Test `tests/availability/summaryDst.test.ts`.

**Interfaces:** Produces `summarizeAvailability` (same signature), `DayAvailability` without `minutesInDay`, `formatSpan(span, Pick<DayAvailability, "tzAbbr">)`.

- [ ] **Step 1: Write the failing tests.** Zone `America/Los_Angeles`, 2027, each call `days: 1`, `now` at that day's local midnight unless stated; assert `free` exactly.

| Case | Rules (minutes) | Commitment (UTC) | Expected `free` |
|---|---|---|---|
| ordinary 03-07 | 540-1020 | booked 03-07 17:00-18:00 | 600-1020 |
| spring 03-14 | 540-1020 | booked 03-14 16:00-17:00 | 600-1020 |
| fall 11-07 | 540-1020 | booked 11-07 17:00-18:00 | 600-1020 |
| across the missing hour | 0-360 | busy 03-14 09:30-10:30 | 0-90, 210-360 |
| across the repeated hour | 0-360 | busy 11-07 08:30-09:15 | 0-60, 120-360 |
| first pass only | 0-360 | busy 11-07 08:15-08:45 | 0-75, 105-360 |
| ends at the change | 0-360 | busy 11-07 08:30-09:00 | 0-90, 120-360 |
| long span | 0-360 | busy 11-07 07:30-11:00 | 0-30, 180-360 |
| all day, spring | 0-1440 | busy 03-14 08:00 to 03-15 07:00 | none |
| all day, fall | 0-1440 | busy 11-07 07:00 to 11-08 08:00 | none |
| past today, spring (`now` 19:00Z) | 540-1020 | none | 720-1020 |
| past today, fall (`now` 20:00Z) | 540-1020 | none | 720-1020 |
| past, first pass (`now` 11-07 08:30Z) | 0-360 | none | 90-360 |
| past, second pass (`now` 11-07 09:10Z) | 0-360 | none | 120-360 |

Also: `days: 3` with 0-1440 rules on every weekday, a busy block from day 1 22:00 to day 3 02:00 local leaves day 1 open until 1320, day 2 empty, day 3 open from 120. `formatSpan({start:0,end:1440}, day)` is `"All day"` on both change days; `{start:0,end:1380}` is not.

- [ ] **Step 2: Run** `node --import tsx --test tests/availability/summaryDst.test.ts`. Expected: FAIL on the change-day rows; ordinary passes.
- [ ] **Step 3: Replace `clipToDay`** (used for busy, booked and past-today) with wall-clock spans:

```ts
const QUARTER_MS = 15 * 60_000;
const offsetMinutes = (at: number, zone: string): number => {
  const [, sign, h, m] = /^([+-])(\d\d):(\d\d)$/.exec(formatInTimeZone(at, zone, "xxx")) ?? ["", "+", "0", "0"];
  return (sign === "-" ? -1 : 1) * (Number(h) * 60 + Number(m));
};
const wallMinute = (at: number, zone: string): number => Number(formatInTimeZone(at, zone, "H")) * 60 + Number(formatInTimeZone(at, zone, "m"));

/** Every wall-clock minute [startsAt, endsAt) touches on this local day. Where the hour repeats, a span across the change covers both. */
const clipToDay = (startsAt: Date, endsAt: Date, dayStart: Date, dayEnd: Date, zone: string): DaySpan | null => {
  const s = Math.max(startsAt.getTime(), dayStart.getTime());
  const e = Math.min(endsAt.getTime(), dayEnd.getTime());
  if (e <= s) return null;
  let start = wallMinute(s, zone);
  let end = wallMinute(e - 1, zone) + 1;
  const before = offsetMinutes(s, zone);
  const repeated = before - offsetMinutes(e - 1, zone);
  if (repeated > 0) {
    let change = Math.floor(s / QUARTER_MS) * QUARTER_MS + QUARTER_MS;
    while (offsetMinutes(change, zone) === before) change += QUARTER_MS;
    const repeatsFrom = wallMinute(change, zone);
    start = Math.min(start, repeatsFrom);
    end = Math.max(end, repeatsFrom + repeated);
  }
  return end > start ? { start, end } : null;
};
```

Time already past today is `clipToDay(dayStart, now, dayStart, dayEnd, zone)`. `formatSpan` treats `end >= 1440` as the full day; delete `minutesInDay`.
- [ ] **Step 4: Run** the new file, then the full suite and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(availability): open hours use the wall clock on clock-change days`.

### Task 2: Migration 0020, schema and validation

**Files:** Create `src/db/migrations/manual/0020_availability_share_links.sql`, `src/db/availabilityShareSchema.ts`, `src/lib/validation/availabilityShare.ts`; Test `tests/shareLinks/schema.test.ts`.

**Interfaces:** Produces table export `availabilityShareLinks`; `MAX_ACTIVE_LINKS = 5`, `SHARE_DAYS_OPTIONS = [7, 30, 90] as const`, `DEFAULT_SHARE_DAYS = 30`, `LABEL_MAX = 60`; `createShareLinkSchema` `{ label: string; days: 7 | 30 | 90 }`; `revokeShareLinkSchema` `{ linkId: uuid }`.

- [ ] **Step 1: Failing tests:** SQL has every column and check in the spec's Data block, `IF NOT EXISTS` on the table and index, no `ALTER` or `DROP`. Schema: label is trimmed; `""` and spaces give "Give the link a label."; 61 characters "Keep the label to 60 characters."; days 14 or `"30"` "Choose 7, 30 or 90 days."; extra keys are dropped; a non-uuid `linkId` fails.
- [ ] **Step 2: Run** the file. Expected: FAIL, module not found.
- [ ] **Step 3: Write** the three files (schema file separate from `schema.ts`, like `calendarFeedSchema.ts`).
- [ ] **Step 4: Run** the file and suite. Expected: PASS.
- [ ] **Step 5: Apply to demo twice** with a scratch script that refuses any database but `terpdesk_demo`. Expected: both runs succeed; the column list is unchanged.
- [ ] **Step 6: Commit** `feat(share-links): 0020 table and validation`.

### Task 3: Store (cap, revoke, rate-limited view)

**Files:** Create `src/lib/availabilityShare/store.ts`; Test `tests/shareLinks/store.test.ts`.

**Interfaces (Produces):**
```ts
export const SHARE_VIEW_LIMIT = 60;
export interface ShareLinkSummary { id: string; label: string; createdAt: string; expiresAt: string; lastViewedAt: string | null }
export type ShareTouch = { kind: "unknown" } | { kind: "limited" } | { kind: "ok"; interpreterId: string; expiresAt: Date };
export function listActiveLinks(interpreterId: string): Promise<ShareLinkSummary[]>; // newest first
export function createLink(input: { interpreterId: string; label: string; tokenHash: string; expiresAt: Date }): Promise<{ ok: true; id: string } | { ok: false }>;
export function revokeLink(interpreterId: string, linkId: string): Promise<boolean>;
export function touchLink(tokenHash: string): Promise<ShareTouch>;
```

- [ ] **Step 1: Failing tests:** `createLink` runs `execute` (advisory lock), then the count, then the insert; count 4 inserts, count 5 returns `{ ok: false }` with no insert; the count's `where` renders interpreter id, `revoked_at is null`, `expires_at > now()`. List uses the same condition and never selects `token_hash`. `revokeLink` renders both ids and `revoked_at is null`; no row gives `false`. `touchLink` is one `update` (no select) whose `where` renders hash, not revoked, not expired; no row is `unknown`; `windowCount` 60 is `ok`, 61 `limited`; the `set` includes `windowStartedAt`, `windowCount`, `lastViewedAt`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement,** copying the `case when` window logic of `touchFeed`; lock key `share-links:<interpreterId>` via `pg_advisory_xact_lock(hashtext(...))`.
- [ ] **Step 4: Run** file and suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(share-links): store with five-link cap and view limit`.

### Task 4: Open-times view and page loader

**Files:** Create `src/lib/availabilityShare/publicView.ts`, `src/lib/availabilityShare/page.ts`; Modify `src/lib/availability/fitRules.ts` (export `isCancelledStatus(status: unknown): boolean`, used by `bookingOverlaps`); Tests `tests/shareLinks/publicView.test.ts`, `tests/shareLinks/page.test.ts`.

**Interfaces:** Consumes Task 1 and `touchLink`. Produces:
```ts
export const SHARE_WINDOW_DAYS = 28;
export interface OpenDay { date: string; label: string; tzAbbr: string; open: DaySpan[] }
export interface OpenTimes { name: string; zone: string; expiresAt: string; days: OpenDay[] }
export function readViewerIdentity(interpreterId: string): Promise<{ name: string; zone: string } | null>;
export function hasWeeklyHours(interpreterId: string): Promise<boolean>;
export function readOpenDays(interpreterId: string, zone: string, now: Date): Promise<OpenDay[]>; // throws when anything is unreadable
export type SharePage = { kind: "missing" } | { kind: "limited" } | { kind: "unavailable" } | { kind: "ok"; view: OpenTimes };
export function loadSharePage(segment: string, now?: Date): Promise<SharePage>;
```

- [ ] **Step 1: Failing view tests:** 28 days; result keys are exactly those above, each day exactly `date,label,tzAbbr,open`. Planted `title`, `label`, client and setting values on rows never appear in `JSON.stringify`. Selected fields are exactly: busy `startsAt,endsAt`; offers `requestId,reqStatus,reqData,reqCreatedAt`; rules `weekday,startMinute,endMinute`; exceptions `onDate,available,startMinute,endMinute`. The offers `where` binds `accepted` (pending never blocks). A booking, a busy block and a personal job each remove their time; cancelled and canceled do not; a day-off exception gives `open: []`.
  - Review Focus 3: `reqData { startsAt: "soon" }` created today rejects; readable end three days ago with unreadable start resolves.
  - Review Focus 5: zone `Asia/Tokyo`, `now` `2027-01-10T20:00:00Z` gives first date `2027-01-11`.
  - 42P01 on personal jobs resolves with none; any error (including 42P01) on busy, rules, exceptions or offers rejects.
- [ ] **Step 2: Failing page tests:** malformed segment (short, `.ics` suffix, slash) is `missing` with no query; unknown is `missing`; 42P01 on `availability_share_links` is `missing`; another error there `unavailable`; over limit `limited` with no calendar read; no interpreter row `missing`; any read failure `unavailable`; success is `ok` with `expiresAt` from the row.
- [ ] **Step 3: Run** both. Expected: FAIL.
- [ ] **Step 4: Implement.** Ids from `resolveInterpreterIds`; zone from the profile via `getIanaZone`, default `America/Los_Angeles`; reads cover `now` to `now` + 29 days; `days[].open` is the summary's `free`. Every error path logs with `logError` and no token.
- [ ] **Step 5: Run** both and suite. Expected: PASS.
- [ ] **Step 6: Commit** `feat(share-links): open-times view that fails closed`.

### Task 5: Server actions

**Files:** Create `src/app/actions/availabilityShare.ts`; Test `tests/shareLinks/actions.test.ts`.

**Interfaces (Produces):**
```ts
export type ShareLinksState =
  | { status: "ok"; links: ShareLinkSummary[]; viewerName: string; hasWeeklyHours: boolean }
  | { status: "not_ready" | "not_linked" | "error" };
export type ShareLinkChange = { success: true; state: ShareLinksState; url?: string } | { success: false; error: string };
export function getMyShareLinks(): Promise<ShareLinksState>;
export function createShareLink(input: { label: string; days: number }): Promise<ShareLinkChange>;
export function revokeShareLink(input: { linkId: string }): Promise<ShareLinkChange>;
```
Copy: "Connect your interpreter profile (use the link we emailed you) before sharing your times." / "Share links are not set up on this database yet. Please check back soon." / "Set your usual weekly hours first." / "You already have 5 active links. Revoke one to make another." / "That link is already off." / "We could not do that. Please try again."

- [ ] **Step 1: Failing tests:** each action refuses no session and agency with no query; ids come only from the session (an `interpreterId` in the input is ignored); no weekly rule refuses with no insert; the url is `<base>/open-times/<43 chars>`, its SHA-256 equals the inserted `tokenHash`, and the secret and label appear in no audit row; `expiresAt` is `days` × 24 h from now (±1 min) for 7, 30, 90; cap message; revoke is scoped and audited, and a miss gives "That link is already off."; 42P01 gives `not_ready` / the not-ready message.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** on the pattern of `actions/calendarFeed.ts`; audit `availability_link_created` (`linkId=…; days=…`) and `availability_link_revoked` (`linkId=…`).
- [ ] **Step 4: Run** file and suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(share-links): interpreter actions`.

### Task 6: Public page

**Files:** Create `src/app/open-times/[token]/page.tsx`, `src/app/open-times/[token]/not-found.tsx`, `src/components/share/OpenTimesView.tsx`; Modify `next.config.mjs`; Test `tests/shareLinks/publicPage.test.ts`.

**Interfaces:** Consumes `loadSharePage`. `OpenTimesView({ result }: { result: Exclude<SharePage, { kind: "missing" }> })`.

- [ ] **Step 1: Failing tests** (static render, as `tests/signup/screens.test.ts`): ok shows the name, "Open times", zone, "This link expires Jan 5, 2027." (date in the interpreter's zone), each day label, ranges "9:00 AM – 11:00 AM", "All day", "No open times"; a day whose abbreviation differs from the first shows it. No `<a>`, `<button>` or `<form>`. `limited`: "This link has been opened too often. Try again later." `unavailable`: "Open times are temporarily unavailable. Please try again soon." Neither shows a time. Not-found: "This link is not available." Page source has `dynamic = "force-dynamic"`, `index: false, follow: false`, `referrer: "no-referrer"`, calls `notFound()` for `missing`. `nextConfig.headers()` returns source `/open-times/:token*` with `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow`. `requiredRoleForPath("/open-times/x")` is null.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `bg-[var(--canvas)]` page, `BrandLockup tone="onLight"`, one white card, a `<dl>` with one row per day that stacks below `sm`; `formatMinute` for ranges.
- [ ] **Step 4: Run** file, suite, `npx tsc --noEmit`, `npm run lint`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(share-links): public open-times page`.

### Task 7: Calendar card

**Files:** Create `src/hooks/useShareLinks.ts`, `src/components/calendar/interpreter/{ShareLinksCard,ShareLinksBody,ShareLinkRow}.tsx` and `cardStyles.ts`; Modify `CalendarFeedCard.tsx` (import `CARD_BUTTON`, `CARD_OUTLINE`), the Interpreter Calendar page (card after `<CalendarFeedCard />`), `src/connected/availability.tsx` (only `id="weekly-hours"` on the weekly hours card); Test `tests/shareLinks/card.test.ts`.

**Interfaces:** Consumes Task 5. `useShareLinks()` returns `{ state, url, busy, error, create(label, days), revoke(linkId) }`, `busy: "create" | string | null`, ignoring calls while busy. `ShareLinksBody` takes that object as props and imports no action.

- [ ] **Step 1: Failing tests** (static render of the body): title "Share your open times"; "Viewers see: Sam R., your time zone, and open times for the next 4 weeks."; "2 of 5 links"; label input with `maxlength="60"` and "Only you see this. No client names or patient details."; radios 7, 30 (checked), 90; "Create link". Rows show label, "expires Jan 5", "last opened Dec 3" or "not opened yet", "Revoke". With `url`: the address, "Copy link", "Copy this link now. For your security it is shown only once." Five links: submit disabled and "Revoke one to make another." No hours: no form, "Set your usual weekly hours first." linking `#weekly-hours`; with links also "your links show no open times". Each problem status shows its Task 5 or load-error text. Source holds "Turn this link off? Anyone using it will see that it is not available.", "Yes, revoke", "Keep it". The card sits between the feed card and "Manage availability"; the existing feed card tests still pass; every new file is under 300 lines, no `any`, no em-dash, no hex.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** on `CalendarFeedCard`'s markup: `id="share-links"`, `data-share-links`, `aria-labelledby`, `Share2` icon in the tinted square, confirm step as an `alertdialog`. The label input clears after a successful create.
- [ ] **Step 4: Run** file, suite, tsc, lint. Expected: PASS.
- [ ] **Step 5: Commit** `feat(share-links): Calendar card`.

### Task 8: Security note and record

**Files:** Modify `security.md`, the spec; Test `tests/shareLinks/files.test.ts`.

- [ ] **Step 1: Failing test:** `security.md` section 3 contains the spec's exception bullet word for word; all files listed in Tasks 1 to 7 exist and meet the file rules.
- [ ] **Step 2: Run** (FAIL), add the bullet, add "What was built differently" to the spec, run (PASS).
- [ ] **Step 3: Commit** `docs(share-links): security exception and record`.

### Task 9: Proof on `terpdesk_demo`

**Files:** scratch scripts only (scratchpad).

- [ ] **Step 1: Gates:** full suite, `npx tsc --noEmit`, `npm run lint`. Expected: all pass.
- [ ] **Step 2: Real Postgres,** synthetic `e2e53-*@example.invalid` interpreter: 10 parallel `createLink` give exactly 5; 80 parallel `touchLink` on one link give 60 `ok`, 20 `limited`; stored hashes are 64 hex and no secret is in any row or audit entry.
- [ ] **Step 3: Memory-safe browser run.** Check free memory (stop and report under 1.5 GB). Production build and `next start -p 3935` with demo `DATABASE_URL`, `EMAIL_SILENT_MODE=true`, fake AWS keys, `NODE_OPTIONS=--max-old-space-size=1536`. Headless Chrome (`--disable-gpu --disable-dev-shm-usage --no-sandbox`), **one width per foreground run** under 10 minutes: 1280, 900, 390.
  - Each width: no horizontal overflow; 44 px controls at 390; hours not set then set; create, copy shown once, gone after reload; open signed out; planted busy title, job label and link label absent from the HTML; a booked slot is not listed; revoke gives the not-available page.
  - Once: response status 404 and identical body for unknown, revoked and expired; headers include `no-referrer`, `noindex`, `no-store`; the 61st view shows the limit message; table renamed (restored in a `finally`) shows 404 and "not set up".
- [ ] **Step 4: Clean up:** delete synthetic rows, confirm zero, stop server and Chrome by process.
- [ ] **Step 5:** Record results in the ledger; then the final whole-branch review. Do not push.

---

## Cutover (owner actions, not part of execution)

1. Apply `0020` to production only when asked (order with the deploy does not matter; both sides fail closed). Personal jobs count only once `0014` is applied.
2. Done on `cutover/slices-g-h`: the runner is now `scripts/cutover-0014-0020.mjs` and includes `0020`; the `security.md` and `GlobalContext` overlaps with Slice G merged without conflict.
3. Task 1 can ship on its own before the rest if wanted.
