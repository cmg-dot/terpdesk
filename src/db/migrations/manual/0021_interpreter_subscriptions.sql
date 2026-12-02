-- Interpreter Pro subscriptions. Applied by hand like 0006 to 0020: to terpdesk_demo first, and to production only when the owner asks
-- (node scripts/apply-migration.mjs 0021_interpreter_subscriptions <database> --yes). Idempotent and additive: TWO NEW tables, no change to
-- any existing table, so code that predates it, and a database without it, keep working (the subscription code fails open: with no
-- table, everyone has Pro). It depends only on interpreters.
--
-- interpreter_subscriptions   one row per interpreter who has started a Stripe Checkout. The free 30-day trial is computed from dates and
--                             is not stored here.
--   stripe_customer_id     the Stripe customer made for this interpreter at first Checkout. Never read from a request.
--   stripe_subscription_id the Stripe subscription, once there is one.
--   stripe_status          Stripe's own status word ('none' until the first subscription event).
--   current_period_end     when the paid period ends.
--   cancel_at_period_end   set = cancelled, but paid through current_period_end.
--   past_due_since         when payment first failed; the 14-day grace starts here. NULL when not past due.
--   stripe_event_at        the time of the newest Stripe event applied, so an older event that arrives late is ignored.
--
-- stripe_events              every Stripe event id already applied, so a repeat delivery is recognised and writes nothing.

CREATE TABLE IF NOT EXISTS interpreter_subscriptions (
  interpreter_id uuid PRIMARY KEY REFERENCES interpreters(id) ON DELETE CASCADE,
  stripe_customer_id text NOT NULL UNIQUE,
  stripe_subscription_id text UNIQUE,
  stripe_status text NOT NULL DEFAULT 'none',
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  past_due_since timestamptz,
  stripe_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS stripe_events (
  event_id text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now()
);
