# Interpreter Pro subscription: design

Date: 2026-12-03. Branch `feat/interpreter-pro-subscription` (off `main`). Rules from Christy, answers confirmed by the owner the same day. Design only: no code, no migration, nothing on production.

## Intent

Interpreters get the agency work for free, always. The standalone business toolkit (Interpreter Pro) is free for 30 days with no card, then $9 a month through Stripe. A lapsed interpreter never loses data and never loses agency work.

**Always free:** joining agencies, offers, job details and prep files, agency hours, ODHH travel, agency mileage (`/mileage`), profile, credentials, availability.

**Pro:** (1) personal jobs and their miles (`/my-work`, jobs tab), (2) expenses and tax summary, (3) personal glossary, (4) CEU and renewal tracker, (5) private `.ics` feed, (6) open-times share links. Slice I (direct-client invoicing) gets the same guard when it is built; not in this slice.

## The rule (one pure function)

`getInterpreterEntitlement(interpreterId)` in `src/lib/subscription/entitlement.ts` returns `{ canUsePro, state, trialEndsAt, periodEnd, graceEndsAt }`. `state` is `trialing | active | past_due | canceling | free`.

- **Trial:** ends `max(PRO_ROLLOUT_AT, the login's created_at) + 30 days`. Existing interpreters get 30 days from rollout; new sign-ups get 30 days from sign-up. Computed, not stored, so no backfill and no row per interpreter.
- **Active:** Stripe status `active` or `trialing`, and `current_period_end` in the future.
- **Canceling:** the subscription is cancelled but paid-through: Pro until `current_period_end`, then free.
- **past_due:** Pro for 14 days from `past_due_since` (first failed payment), then free.
- **Free:** none of the above.
- **Fails open:** no subscription row, a database without migration 0021, or a read error all count as Pro. A missing table or a blip must never lock out someone who paid.
- **Gating off:** unless `PRO_ROLLOUT_AT`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `STRIPE_PRICE_ID` are all set, everyone is Pro and no upgrade UI shows. This is how production stays untouched until the owner adds the variables. (My call: `PRO_ROLLOUT_AT` is an environment value, not a code constant, so the trial clock starts when enforcement does, not when the code deploys.)

The server computes the answer; the browser is only told it (`canUsePro`, `state`, days left).

## Lapsed behaviour (read-only, exports allowed)

| Surface | Trial, active, grace | Lapsed (free) |
|---|---|---|
| Personal jobs, expenses, glossary, CEUs: view | yes | yes, read-only |
| Create, edit, glossary CSV import | yes | blocked, upgrade prompt |
| Delete own record | yes | allowed (my call: it is their own data) |
| CSV exports of their own data (4 routes) | yes | yes |
| Create or rotate `.ics` feed / share link | yes | blocked |
| Revoke a feed or share link | yes | allowed (my call: a safety action) |
| `GET /api/calendar/feed/[token]`, `/open-times/[token]` | normal | the identical 404 / "missing" page; tokens stay in the database |
| Every agency path | free | free, unchanged |

Resubscribing revives the same links. The upgrade prompt says: agency jobs stay free in terpDESK Calendar and Jobs; external `.ics` sync and open-times links are Pro. Risk, stated up front: some calendar apps drop a feed after repeated 404s, so a resubscriber may need to re-add it.

## Where it applies

- **Writes:** new `requireInterpreterPro()` beside `requireInterpreter()` in `src/lib/auth/guards.ts`. Swapped into the write actions of `personalJobs`, `expenses`, `glossary` (incl. import), `ceu`, `calendarFeed` (create, rotate, set detail) and `availabilityShare` (create). Reads, deletes, revokes and the four export routes keep `requireInterpreter()`. Result-style actions return a clear "Pro" message instead of throwing.
- **Public endpoints:** check immediately after the token resolves to an interpreter id (`touchFeed`, `touchLink`).
- **UI:** the My work, Prep glossary, Profile CEU, and Calendar feed/share cards show a banner and disable create/edit/import when `canUsePro` is false. Last 7 days of a trial show a small "N days left" note on those surfaces only.
- **Must stay ungated (tested):** `availability/conflict.ts`, `batchFit.ts`, `availabilityView.ts`, `personalJobBlocks.ts`. A lapsed interpreter's personal jobs still block their time for agency offers, or agencies could double-book them. A test fails if any agency-path file imports the Pro guard.

## Data (migration `0021_interpreter_subscriptions.sql`, manual, additive)

- `interpreter_subscriptions`: `interpreter_id` PK (cascade), `stripe_customer_id` unique, `stripe_subscription_id` unique nullable, `stripe_status`, `current_period_end`, `cancel_at_period_end`, `past_due_since`, `updated_at`. A row appears at first Checkout.
- `stripe_events`: `event_id` PK, `received_at`: the idempotency ledger.
- Applied to `terpdesk_demo` first; production only when the owner asks. Code written before the table exists fails open, like slices G and H.

## Stripe

- **`POST /api/subscription/checkout`** (`requireInterpreter`): find or create the customer (interpreter id in metadata and `client_reference_id`), then a Checkout Session, `mode: subscription`, the one `STRIPE_PRICE_ID`, return URLs from `getBaseUrl()`. If at least 48 hours of the free trial remain, pass `subscription_data.trial_end = trialEndsAt` so they keep their full 30 days; under 48 hours (Stripe's minimum), or expired, billing starts now. A lapsed interpreter never gets a second trial.
- **`POST /api/subscription/portal`** (`requireInterpreter`): a Billing Portal session for that interpreter's own customer id, never one from the client.
- **`POST /api/webhooks/stripe`** (public, `runtime = "nodejs"`): fail closed if `STRIPE_WEBHOOK_SECRET` is unset; verify `Stripe-Signature` on the raw body (`req.text()`); bare 400 on a bad signature. Insert `event_id` into `stripe_events` `ON CONFLICT DO NOTHING` and skip a repeat; 500 on a processing error so Stripe retries. Handles `checkout.session.completed`, `customer.subscription.created|updated|deleted`, `invoice.paid`, `invoice.payment_failed`. Updates key on the subscription id and never move `current_period_end` backwards (events arrive out of order). Logs event ids and statuses only, never names or emails.
- **The webhook is the truth.** The `/upgrade` return page says "confirming" until it lands; the redirect alone never grants Pro.
- **`/upgrade`** (interpreter prefix, added to `routes.ts` and the middleware matcher): state, price, trial end or renewal date, Upgrade and Manage billing buttons. No em-dashes in its copy.
- **Dependency:** the `stripe` package, one exact pinned version. **Env:** demo gets Stripe test-mode keys; production gets none until the owner says so.

## Legal copy (same pass)

- Terms, "Interpreter subscriptions": a 30-day free trial with no card; it ends on its own; optional $9 a month through Stripe only if the interpreter chooses to upgrade; no automatic charge without consent; cancel any time in the billing portal; access continues to the end of the paid period; no refunds for partial months; after a lapse, existing data stays and is viewable and exportable. Bump `effectiveDate`.
- Privacy Policy: replace "Neon (PostgreSQL database hosting)" with AWS RDS under the Amazon Web Services entry. Bump `effectiveDate`.
- The wording is a draft for the owner to approve; it is legal text, so counsel may want to read it.

## Not changing

Agency offer, hours, timesheet, cancellation, mileage and travel paths; `/mileage` (agency-only; personal miles live inside personal jobs); agency staff screens (staff never see subscription state); the existing agency payroll "billing" feature and its flag; slice I; emails (no trial reminder mail in this slice).

## Approaches considered

1. **Columns on `interpreters`.** Fewer tables, but every `interpreters` read and every old deploy touches new columns. Rejected.
2. **Dedicated table, trial computed from dates, one guard** (chosen). No backfill, additive, fails open, one choke point for writes.
3. **Stripe-only (trial and all in Stripe).** Needs a Stripe record for all 182 existing interpreters, and the trial would depend on Stripe being reachable. Rejected.

## Test plan

- Entitlement table: new vs existing trial dates, day 30 boundary, active, canceling, `past_due` day 13 / 15, free, no row, missing table, gating off.
- Guard: each Pro write blocked when lapsed with a clear message; reads, deletes, revokes and the four exports still work; an import-scan test that no agency-path file uses the Pro guard.
- The conflict, batch-fit and availability checks still see a lapsed interpreter's personal jobs.
- Public feed and share page: 200 in trial, identical 404 when lapsed, revived after resubscribing.
- Webhook: bad signature, unset secret, replayed event, out-of-order events; Checkout `trial_end` at 47 h, 49 h and expired.
- Browser on `terpdesk_demo` with Stripe test keys (Stripe CLI listener, test card): trial, upgrade, failed payment, cancel, lapse, resubscribe, at 390 and 1280 wide; then the full unit suite, `tsc` and lint.

## Open items for the owner

- The `PRO_ROLLOUT_AT` date (set when you decide to turn enforcement on).
- Stripe test-mode keys and a test price for `terpdesk_demo`.
- Sales tax on the $9 (Stripe Tax is not in this slice).
