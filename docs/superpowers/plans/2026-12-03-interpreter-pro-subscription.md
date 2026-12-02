# Interpreter Pro Subscription Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Interpreters get agency work free forever and a 30-day no-card trial of the business toolkit, then $9 a month through Stripe; a lapsed interpreter keeps and can export all data but cannot add or change it.

**Architecture:** One pure rule (`entitlementOf`) fed by two facts (the login's creation date, an optional Stripe subscription row) decides `canUsePro`. A message-returning guard (`proLockMessage`) sits in the write actions of the six Pro features; two public endpoints check it after their token resolves. Stripe Checkout, Billing Portal and a signature-verified, idempotent webhook keep the row current. Everything is off, and fails open, unless `PRO_ROLLOUT_AT` and three `STRIPE_*` variables are set.

**Tech Stack:** Next.js 14.2 App Router, TypeScript strict, Drizzle/postgres-js, next-auth v4, zod, `stripe@23.1.0` (exact pin), node test runner with the fake-db harness `tests/availability/harness.ts`.

**Spec:** `docs/superpowers/specs/2026-12-03-interpreter-pro-subscription-design.md` (approved 2026-12-03). The spec wins over this plan.

**Test command (`TEST`):** `node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test <file>`; whole suite `npm test`; also `npx tsc --noEmit` and `npm run lint`.

## Global Constraints

- Branch `feat/interpreter-pro-subscription`. Nothing touches production; no push until the owner asks. Migration `0021` goes to `terpdesk_demo` only. Commits end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Files stay under about 300 lines, zero `any`, brand tokens only (`--forest`, `--sage`, `--ink`, `--banner-edge`, `--tint`). Reuse before writing: `requireInterpreter`, `isMissingTable`, `logError`, `getBaseUrl`, `writeAuditLog`.
- Review `security.md` before every route, action and DB write; add its "Subscriptions" section in Task 10.
- No em-dash in any new interpreter-facing copy. Logs carry event ids and statuses only, never names, emails or card data. Audit rows carry identifiers only.
- Gating is on only when `subscriptionConfig()` is non-null. Off, missing table, missing row, or read error all mean `canUsePro: true`.
- Constants: `TRIAL_DAYS = 30`, `PAST_DUE_GRACE_DAYS = 14`, `MIN_TRIAL_END_HOURS = 48`.
- Never gate: `availability/conflict.ts`, `batchFit.ts`, `personalJobConflict.ts`, `personalJobBlocks.ts`, `availabilityView.ts`, offers, hours, timesheets, `/mileage`, any export route, any delete, any revoke.

## Review Focus

1. A lapsed interpreter's personal jobs must still block agency offers and fit checks (Task 4).
2. A replayed or out-of-order Stripe event must not undo newer state, and a failed apply must not burn the event id (Task 7).
3. No `users` row, no table, or a database error must open, never lock (Task 3).
4. Delete, revoke and the four exports must keep working when lapsed; a resubscribe revives the same tokens (Tasks 4, 5).
5. Exact boundaries: trial ends at the instant `+30d`; `past_due` at `+14d`; `trial_end` at 47 h vs 49 h; no second trial after a lapse (Tasks 2, 6).
6. The portal and checkout take the customer only from the session's own row, never from the request (Task 6).

## File Structure

`src/lib/subscription/`: `config.ts`, `entitlement.ts` (pure), `store.ts` (facts read), `service.ts` (fail-open wrappers, lock message), `copy.ts` (all user copy), `stripeClient.ts`, `checkout.ts`, `subscriptionStore.ts` (writes), `webhook.ts`. Also `src/db/subscriptionSchema.ts`, `src/app/actions/subscription.ts`, `src/app/api/subscription/{checkout,portal}/route.ts`, `src/app/api/webhooks/stripe/route.ts`, `src/app/(interpreter)/upgrade/page.tsx`, `src/components/subscription/{ProNotice,UpgradePanel}.tsx`, `src/hooks/useProView.ts`, `scripts/apply-migration.mjs`. Tests in `tests/subscription/`.

---

### Task 1: Migration 0021, schema, apply script

**Files:** Create `src/db/migrations/manual/0021_interpreter_subscriptions.sql`, `src/db/subscriptionSchema.ts`, `scripts/apply-migration.mjs`, `tests/subscription/migration.test.ts`. Also commit the spec and this plan.

**Interfaces:** Produces tables `interpreter_subscriptions(interpreter_id uuid PK -> interpreters ON DELETE CASCADE, stripe_customer_id text NOT NULL UNIQUE, stripe_subscription_id text UNIQUE, stripe_status text NOT NULL DEFAULT 'none', current_period_end timestamptz, cancel_at_period_end boolean NOT NULL DEFAULT false, past_due_since timestamptz, stripe_event_at timestamptz, created_at, updated_at timestamptz NOT NULL DEFAULT now())` and `stripe_events(event_id text PK, received_at timestamptz NOT NULL DEFAULT now())`; Drizzle exports `interpreterSubscriptions`, `stripeEvents`, `SelectInterpreterSubscription`.

- [ ] **Step 1 (test first):** `migration.test.ts` asserts the SQL file is idempotent (`CREATE TABLE IF NOT EXISTS` for both tables, no `DROP`/`ALTER ... DROP`), touches no table but these two, and that every column named above appears in both the SQL and `subscriptionSchema.ts`. Run it: FAIL (files missing).
- [ ] **Step 2:** Write the SQL (header comment in the style of `0020`: applied by hand, demo first, additive, depends only on `interpreters`), and the Drizzle schema (separate file, like `availabilityShareSchema.ts`). Run: PASS.
- [ ] **Step 3:** `scripts/apply-migration.mjs <stem> <database> [--yes]`: connection code copied from `scripts/cutover-0014-0020.mjs` (`.env` `DATABASE_URL` with the database name swapped, `databaseSslOptions()`, abort if `current_database()` differs). Without `--yes` it only reports whether the table exists (read-only transaction); with `--yes` it applies the one file in one transaction with `lock_timeout 5s`. Extend `migration.test.ts` to assert the script refuses a write without `--yes`, by source inspection.
- [ ] **Step 4:** Commit: `feat(subscription): migration 0021 and schema`.

---

### Task 2: Config and the pure rule

**Files:** Create `src/lib/subscription/config.ts`, `entitlement.ts`, `tests/subscription/entitlement.test.ts`.

**Interfaces:** Produces
`subscriptionConfig(env?: Record<string, string | undefined>): SubscriptionConfig | null` with `SubscriptionConfig = { rolloutAt: Date; priceId: string }`; non-null only when `PRO_ROLLOUT_AT` parses as a date and `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID` are non-blank.
`type ProState = "off" | "trialing" | "active" | "canceling" | "past_due" | "free"`;
`SubscriptionFacts = { stripeStatus: string; currentPeriodEnd: Date | null; cancelAtPeriodEnd: boolean; pastDueSince: Date | null }`; `EntitlementFacts = { loginCreatedAt: Date | null; subscription: SubscriptionFacts | null }`;
`Entitlement = { canUsePro: boolean; state: ProState; trialEndsAt: Date | null; periodEnd: Date | null; graceEndsAt: Date | null }`; `OPEN_ENTITLEMENT` (`canUsePro: true, state: "off"`, rest null);
`trialEndsAtOf(loginCreatedAt: Date | null, config: SubscriptionConfig): Date` = `max(rolloutAt, loginCreatedAt) + 30 days` (null login uses `rolloutAt`);
`entitlementOf(facts: EntitlementFacts, now: Date, config: SubscriptionConfig): Entitlement`;
`ProView = { enforced: boolean; canUsePro: boolean; state: ProState; trialDaysLeft: number | null; periodEnd: string | null }` and `proViewOf(e: Entitlement, enforced: boolean, now: Date): ProView` (`trialDaysLeft = ceil(remaining / 1 day)` only while `trialing`; ISO strings only, so it crosses to the browser).

Rule order in `entitlementOf`: (a) status `active` or `trialing`: `canceling` if `cancelAtPeriodEnd` and `now < periodEnd` (free once past), else `active`; (b) `past_due` and `now < pastDueSince + 14d`: `past_due` with `graceEndsAt`; (c) otherwise trial: `trialing` iff `now < trialEndsAt` (at the instant: free); (d) else `free`. Any other Stripe status (`canceled`, `unpaid`, `incomplete*`, `paused`, `none`) grants nothing by itself.

- [ ] **Step 1 (test first):** table tests: new login after rollout (`created + 30d`), existing login before rollout (`rollout + 30d`), null login; 1 ms before and at `trialEndsAt`; `active`; `trialing` status; `active + cancelAtPeriodEnd` before and after `periodEnd`; `past_due` at day 13 and 14 (free at exactly 14d); `canceled` mid-trial falls back to the trial; `canceled` after the trial is `free`; `none`. `subscriptionConfig`: all set; each of the four missing or blank in turn; unparseable date. `proViewOf` days-left rounding (29.2 days left shows 30). Run: FAIL.
- [ ] **Step 2:** Implement both files (pure, no imports from `db`). Run: PASS.
- [ ] **Step 3:** Commit: `feat(subscription): the entitlement rule`.

---

### Task 3: Facts read and fail-open service

**Files:** Create `src/lib/subscription/store.ts`, `service.ts`, `copy.ts` (lock message only for now), `tests/subscription/service.test.ts`.

**Interfaces:** Consumes Task 2. Produces `readEntitlementFacts(interpreterId: string): Promise<EntitlementFacts>` (one select of `users.createdAt` via `interpreters` inner join `users` on `interpreters.userId`; one select of `interpreter_subscriptions`; a missing subscriptions table gives `subscription: null` via `isMissingTable`);
`getInterpreterEntitlement(interpreterId: string, now?: Date): Promise<Entitlement>`; `getProView(interpreterId: string, now?: Date): Promise<ProView>`; `proLockMessage(interpreterId: string): Promise<string | null>` (null when `canUsePro`); `PRO_LOCK_MESSAGE` in `copy.ts`: "This needs Interpreter Pro, and your free trial has ended. You can still view and export your records. Upgrade to add or change them."

- [ ] **Step 1 (test first)** with the harness (set and clear `PRO_ROLLOUT_AT` and the `STRIPE_*` variables per test): config absent gives `OPEN_ENTITLEMENT` and issues no query (`state.selects` empty); config present, login created long ago, no subscription row gives `free` and `proLockMessage` returns `PRO_LOCK_MESSAGE`; fresh login gives `trialing`; an `active` row gives Pro; `state.failAlways` on `interpreter_subscriptions` with a missing-table error gives the trial result; a generic database error on `users` gives `OPEN_ENTITLEMENT` and logs once with a code only (spy `console.error`, assert no email or id in the text). Run: FAIL.
- [ ] **Step 2:** Implement. Run: PASS. Commit: `feat(subscription): facts read and fail-open service`.

---

### Task 4: Guard the six Pro write paths

**Files:** Modify `src/app/actions/{personalJobs,expenses,glossary,ceu,calendarFeed,availabilityShare}.ts`; create `src/app/actions/subscription.ts`; tests `tests/subscription/guards.test.ts`, `tests/subscription/agencyPaths.test.ts`.

**Interfaces:** Consumes `proLockMessage`, `getProView`. Produces `getMyProView(): Promise<ProView>` (`'use server'`; `requireInterpreter()` inside try, any failure returns the open view `{ enforced: false, canUsePro: true, state: "off", trialDaysLeft: null, periodEnd: null }`).

Write actions that call `const locked = await proLockMessage(own.interpreterId); if (locked) return { success: false, error: locked };` right after `me()` succeeds and before parsing: `savePersonalJob`, `saveExpense`, `saveGlossaryTerm`, `importGlossaryCsv`, `saveCycle`, `saveEntry`, `createCalendarFeed`, `rotateCalendarFeed`, `setCalendarFeedDetail`, `createShareLink`. Untouched: every `list*/load*/get*`, `deletePersonalJob`, `deleteExpense`, `deleteGlossaryTerm`, `deleteCycle`, `deleteEntry`, `revokeCalendarFeed`, `revokeShareLink`.

- [ ] **Step 1 (test first), `guards.test.ts`:** with the lapsed setup from Task 3, each of the ten write actions returns `{ success: false, error: PRO_LOCK_MESSAGE }` and no insert or update happens (`state.inserted`, `state.updated` empty); the same actions succeed in trial; delete and revoke actions still succeed when lapsed; with no env they never read `interpreter_subscriptions`. Run: FAIL.
- [ ] **Step 2 (test first), `agencyPaths.test.ts`:** (a) source scan: none of the Global-Constraints "never gate" files, nor `respondToOffer.ts`, `submitInterpreterHours.ts`, `submitTimesheet.ts`, `getInterpreterMileage.ts`, `api/offers/response/route.ts`, nor the four export routes imports `@/lib/subscription` or `@/app/actions/subscription`; the ten gated actions' files do. (b) behaviour: with a lapsed interpreter and a personal job overlapping an offer, `hasPersonalJobConflict` (from `personalJobConflict.ts`) still reports the conflict. Run: FAIL on (a)'s positive half only.
- [ ] **Step 3:** Add the guard lines and `getMyProView`. Run the new tests, then `npm test`: PASS, 0 failures (existing tests stay green because gating is off without env).
- [ ] **Step 4:** Commit: `feat(subscription): lapsed interpreters cannot add or change Pro records`.

---

### Task 5: Public endpoints pause when lapsed

**Files:** Modify `src/app/api/calendar/feed/[token]/route.ts`, `src/lib/availabilityShare/page.ts`; test `tests/subscription/publicLinks.test.ts`.

**Interfaces:** Consumes `getInterpreterEntitlement`. Behaviour: after `touch.kind === "ok"`, `if (!(await getInterpreterEntitlement(touch.interpreterId)).canUsePro)` the feed returns the existing `notFound()` response and the share page returns `{ kind: "missing" }`, byte-identical to an unknown token.

- [ ] **Step 1 (test first):** following `tests/shareLinks/publicPage.test.ts`: lapsed owner gives the identical 404 body and headers as an unknown token (feed) and `{ kind: "missing" }` (share); trial owner and active owner give 200 and `ok`; the same token hash that was lapsed is served again once an `active` subscription row exists (resubscribe revives); with no env the lapsed setup still serves 200. Run: FAIL.
- [ ] **Step 2:** Add the check. Run: PASS. Commit: `feat(subscription): feed and open-times links answer 404 when lapsed`.

---

### Task 6: Stripe client, checkout, portal

**Files:** `package.json` (add `stripe` `23.1.0`, exact, via `npm install --save-exact stripe@23.1.0`), create `src/lib/subscription/stripeClient.ts`, `checkout.ts`, `subscriptionStore.ts` (write half), `src/app/api/subscription/checkout/route.ts`, `src/app/api/subscription/portal/route.ts`; tests `tests/subscription/checkout.test.ts`.

**Interfaces:** Produces `getStripe(): Stripe` (reads `STRIPE_SECRET_KEY`; throws if unset; pinned `apiVersion` taken from the installed SDK's `Stripe.LatestApiVersion`);
`checkoutParams(i: { interpreterId: string; customerId: string; priceId: string; trialEndsAt: Date; now: Date; baseUrl: string }): Stripe.Checkout.SessionCreateParams`: `mode: "subscription"`, `customer`, `client_reference_id: interpreterId`, one line item `{ price, quantity: 1 }`, `success_url = baseUrl + "/upgrade?status=success"`, `cancel_url = baseUrl + "/upgrade?status=cancelled"`, `subscription_data: { metadata: { interpreter_id } }` plus `trial_end = floor(trialEndsAt / 1000)` only when `trialEndsAt - now >= 48 h`; no email sent to Stripe (Checkout asks for it);
`startCheckout(interpreterId: string, now?: Date): Promise<{ ok: true; url: string } | { ok: false; reason: "off" | "already_subscribed" | "failed" }>`; `startPortal(interpreterId: string): Promise<{ ok: true; url: string } | { ok: false; reason: "off" | "no_account" | "failed" }>`;
store: `findSubscription(interpreterId: string): Promise<SelectInterpreterSubscription | null>`, `saveCustomer(interpreterId: string, customerId: string): Promise<void>` (insert, `ON CONFLICT (interpreter_id) DO NOTHING`).
Routes: `POST` only, `requireInterpreter()` (401/403 like `api/my-work/export`), no request body is read, JSON `{ url }` on success; `off` gives 404, `already_subscribed` 409 with a plain message, `no_account` 404, `failed` 502; `Cache-Control: no-store`.

- [ ] **Step 1 (test first):** `checkoutParams` at `trialEndsAt = now + 47h` has no `trial_end`; at `+49h` has `trial_end = floor(ms/1000)`; at an expired trial none; success and cancel URLs; `metadata.interpreter_id`. `startCheckout` with a fake Stripe (inject through a module mock of `stripeClient`): config off gives `off` and never calls Stripe; a subscription state of `active`, `canceling` or `past_due` gives `already_subscribed`; a lapsed interpreter gets a session with no `trial_end`; the customer is created once and reused on a second call (one `customers.create`). `startPortal` uses only the stored customer id for the session's own interpreter and returns `no_account` when no row exists. Route tests: unsigned-in gives 401; GET gives 405. Run: FAIL.
- [ ] **Step 2:** Install, implement, run: PASS. Commit: `feat(subscription): checkout and billing portal`.

---

### Task 7: Webhook

**Files:** Create `src/lib/subscription/webhook.ts`, `src/app/api/webhooks/stripe/route.ts`; extend `subscriptionStore.ts`; tests `tests/subscription/webhook.test.ts`.

**Interfaces:** Produces `processStripeEvent(event: Stripe.Event): Promise<"applied" | "ignored" | "duplicate">`: ONE transaction that first inserts `event_id` into `stripe_events` `ON CONFLICT DO NOTHING` (no row inserted gives `duplicate`), then applies. A failed apply rolls back, so the id is not burned and Stripe's retry succeeds.
Applies: `checkout.session.completed` (store the customer and subscription ids against `client_reference_id`); `customer.subscription.created|updated` (status, `current_period_end` read from the installed SDK's field for the subscription's period end, `cancel_at_period_end`, `past_due_since` set to the event time when the status becomes `past_due` and it is null, cleared when the status is anything else); `customer.subscription.deleted` (status `canceled`). The interpreter is found by `stripe_customer_id`, else `subscription.metadata.interpreter_id`; unknown gives `ignored`. An event whose `created` is older than the row's `stripe_event_at` is `ignored` (equal applies). Every other type gives `ignored`.
Route: `POST`, `runtime = "nodejs"`, `dynamic = "force-dynamic"`; fail closed (500, "not configured") when `STRIPE_WEBHOOK_SECRET` or `STRIPE_SECRET_KEY` is unset; read `await req.text()`; missing `Stripe-Signature` or a failed `constructEvent` gives a bare 400; `processStripeEvent` throws gives 500 (so Stripe retries); otherwise 200 `{ received: true }`. Log the event id and type only.

- [ ] **Step 1 (test first):** a signed event (`Stripe.webhooks.generateTestHeaderString` with a test secret) is applied once: row fields set; the same event id again gives `duplicate` and writes nothing; `subscription.updated` older than the stored `stripe_event_at` is `ignored` and changes nothing; `past_due` sets `past_due_since` once and a later `active` clears it; a write failure mid-apply (harness `writeErrors`) rolls back the claim, so the retry applies; unknown customer gives `ignored`; `invoice.paid` gives `ignored`; bad signature gives 400 with nothing written; no secret gives 500; no `Stripe-Signature` gives 400. Run: FAIL.
- [ ] **Step 2:** Implement. Run: PASS. Commit: `feat(subscription): signature-verified idempotent Stripe webhook`.
- Ruling to ledger: the design lists `invoice.paid` and `invoice.payment_failed`; they are acknowledged and recorded in `stripe_events` but not acted on, because the `customer.subscription.updated` that always accompanies them carries the status, and acting on both would write twice. Cost if wrong: none while Stripe keeps sending subscription events.

---

### Task 8: UI gating and the notice

**Files:** Create `src/components/subscription/ProNotice.tsx`, `src/hooks/useProView.ts`; extend `copy.ts`; modify `src/app/(interpreter)/{my-work,prep,profile}/page.tsx`, `src/components/myWork/{MyWorkTabs,PersonalJobsBoard}.tsx`, `src/components/myWork/expenses/{ExpensesTab,ExpensesBoard}.tsx`, `src/components/prep/PrepTabs.tsx`, `src/components/glossary/GlossaryBoard.tsx`, `src/components/profile/ProfileTabs.tsx`, `src/components/profile/ceu/CeuTab.tsx`, `src/components/calendar/interpreter/{CalendarFeedCard,ShareLinksCard}.tsx`; tests `tests/subscription/ui.test.ts`.

**Interfaces:** Produces `ProNotice({ pro, what }: { pro: ProView; what: "personal jobs" | "expenses" | "glossary" | "renewals" | "calendar feed" | "open-times links" })`: renders nothing unless `pro.enforced`; when `!pro.canUsePro` a banner (role `status`, `--tint` background) saying the trial ended, that records stay viewable and exportable, with a link to `/upgrade` (for the two link features it says the link is paused and that agency jobs stay free in terpDESK Calendar and Jobs; external `.ics` sync and open-times links are Pro); when `trialing` with `trialDaysLeft <= 7`, a one-line "N days left" note. `useProView(): ProView | null` (calls `getMyProView` once on mount; `null` means unknown and is treated as unlocked, because the server enforces regardless). Pages pass `pro={await getMyProView()}` to the boards; boards take `locked: boolean` (`pro.enforced && !pro.canUsePro`).
When `locked`: no Add, Import, Edit, Rotate, Create-link or detail-level control renders; Delete and Revoke remain; exports remain; the notice shows above the board.

- [ ] **Step 1 (test first), `ui.test.ts`** (`renderToStaticMarkup`): `ProNotice` renders empty when not enforced, for active, and for a trial with 8 days; shows the banner and the `/upgrade` link when lapsed; shows "3 days left" for a trial with 3. Each board with `locked` true omits its add control text ("Add a personal job", "Add a term", "Import CSV", the expense and cycle/entry add controls, "Rotate link", the create-feed and create-link buttons) and still contains its export link or delete control; with `locked` false it contains them. Run: FAIL.
- [ ] **Step 2:** Implement and wire. Keep every touched file under about 300 lines. Run: PASS; `npx tsc --noEmit` clean.
- [ ] **Step 3:** Commit: `feat(subscription): lapsed interpreters see read-only boards and an upgrade notice`.

---

### Task 9: `/upgrade` page, route prefix, settings card

**Files:** Create `src/app/(interpreter)/upgrade/page.tsx`, `src/components/subscription/UpgradePanel.tsx`; modify `src/lib/auth/routes.ts` (add `"/upgrade"` to `INTERPRETER_PREFIXES`), `src/middleware.ts` (matcher `"/upgrade/:path*"`), `src/app/(interpreter)/interpreter-settings/page.tsx` (an "Interpreter Pro" row linking to `/upgrade`, shown only when enforced); extend `copy.ts` with `upgradeCopy(view: ProView, status: "success" | "cancelled" | null)`; tests `tests/subscription/upgrade.test.ts`.

**Interfaces:** Consumes `getMyProView`. `UpgradePanel({ pro, status })` is a client component with an Upgrade button (POST `/api/subscription/checkout`, then `window.location.assign(url)`) and a Manage billing button (POST `/api/subscription/portal`); errors show in a `role="alert"` line with the route's message; the buttons are 44 px tall. Copy by state: `trialing` (days left, price, no charge until the trial ends); `free` (trial ended, price, what stays free); `active` (renews on the date; Manage billing); `canceling` (access until the date); `past_due` (update the card by `graceEndsAt`; Manage billing); `?status=success` shows "Confirming your payment. This usually takes a few seconds, then refresh" because the webhook, never the redirect, grants Pro. Not enforced: a plain "Interpreter Pro is not switched on yet" with a link home.

- [ ] **Step 1 (test first):** `requiredRoleForPath("/upgrade")` is `interpreter`; the middleware matcher list contains `/upgrade/:path*` (the existing nav and routes tests show how); `upgradeCopy` returns the right sentence for every state and contains no em-dash; `UpgradePanel` renders both buttons for `active`, only Upgrade for `free`, and the confirming line for `success`. Run: FAIL.
- [ ] **Step 2:** Implement. Run: PASS. Commit: `feat(subscription): the upgrade page`.

---

### Task 10: Legal copy and security rules

**Files:** Modify `src/lib/legal/termsAndConditions.ts` (the "Interpreter subscriptions" paragraph, `effectiveDate`), `src/lib/legal/privacyPolicy.ts` (service providers entry, `effectiveDate`), `security.md` (new section 6, "Subscriptions (Stripe)"); test `tests/subscription/legal.test.ts`.

- [ ] **Step 1 (test first):** Terms text contains "30-day trial", "No credit card is needed", "only if you choose to", "$9 per month", "cancel at any time", "view and export", and does not contain "automatically converts"; Privacy text does not contain "Neon" and contains "RDS"; neither new text contains an em-dash; both `effectiveDate` values are equal and later than "October 27, 2026". Run: FAIL.
- [ ] **Step 2:** New Terms paragraph (exact copy): "Every interpreter gets a free 30-day trial of Interpreter Pro. No credit card is needed to start it, and nothing is charged when it ends. After the trial you can upgrade for $9 per month, billed monthly through Stripe, but only if you choose to. The subscription renews monthly until you cancel. You can cancel at any time in the billing portal, and access continues to the end of the period you paid for. We do not offer refunds for partial months. Agency job features stay free whether or not you subscribe. If your trial ends or your subscription lapses, your existing personal jobs, expenses, glossary terms and CEU records are kept: you can still view and export them, but you cannot add or change them, and your calendar feed and open-times links stop working until you subscribe again." Privacy: remove the Neon entry and make the Amazon Web Services entry read "Amazon Web Services (RDS PostgreSQL database hosting, SES and Lambda for email processing, S3 for file storage and backups)". Set both `effectiveDate` to "December 3, 2026" (the owner confirms the real date at ship). `security.md` section: the webhook is public and authenticated only by signature, fails closed, dedupes by event id inside the apply transaction, orders by event time; the customer id is never taken from a request; card data never touches terpDESK; logs carry event ids only. Run: PASS.
- [ ] **Step 3:** Commit: `docs(legal): trial and subscription wording, database host`.
- Ledger the legal wording as a draft awaiting owner (and counsel) approval before merge.

---

### Task 11: Verification

- [ ] **Step 1:** `npm test` (all pass, count recorded), `npx tsc --noEmit`, `npm run lint`: clean.
- [ ] **Step 2:** `node scripts/apply-migration.mjs 0021_interpreter_subscriptions terpdesk_demo` (read-only report), then with `--yes` on `terpdesk_demo` only. Re-run to confirm idempotent. Production is never named.
- [ ] **Step 3 (without keys):** production build and `next start -p 3935` against `terpdesk_demo` following `scratch33/prod54.mjs`, with no `STRIPE_*` or `PRO_ROLLOUT_AT`: every Pro screen behaves exactly as today (gating off), `/upgrade` says not switched on, and the three Stripe routes answer 404 or 400/500-not-configured, never a crash.
- [ ] **Step 4: OWNER HAND-OFF (the point where the test keys go in).** Stop and ask the owner for: Stripe test-mode `STRIPE_SECRET_KEY`, a test-mode `STRIPE_PRICE_ID` ($9/month), a `PRO_ROLLOUT_AT` for the demo, and either the Stripe CLI (`winget install Stripe.StripeCli`, then `stripe listen --forward-to localhost:3935/api/webhooks/stripe`, which prints the `STRIPE_WEBHOOK_SECRET`) or agreement to use signed local replay events instead. The keys go only into the process environment of the verification server (never a committed file, never production, never echoed).
- [ ] **Step 5 (with test keys, demo database, headless Chrome at 390 and 1280 wide, synthetic rows cleaned afterward):** a fresh interpreter sees a trial and can add a personal job; a backdated login (lapsed) sees read-only boards and the banner, can still export CSVs, cannot add, and its feed and share links answer 404 while an agency offer still shows the conflict; Upgrade reaches Stripe Checkout, the test card `4242 4242 4242 4242` completes, the webhook lands, the interpreter is Pro and the same feed link works again; Manage billing opens the portal; a failed-payment test card moves to `past_due` and Pro stays; cancel shows `canceling`, then `free` after the period. No horizontal overflow, no page errors.
- [ ] **Step 6:** Final whole-branch review (most capable model), one fix pass with RED→GREEN tests, suite green. Report rulings and deferred minors. The owner decides when to merge; production steps (migration `0021`, the four variables) are listed in the report, never run.
