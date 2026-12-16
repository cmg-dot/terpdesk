-- Platform Admin panel (/platform). Applied by hand like 0006 to 0024: to a local or demo database first, and to production only when the
-- owner asks (node scripts/apply-migration.mjs 0025_platform_admin <database> --yes). Idempotent and additive: ONE NEW table and ONE NEW
-- nullable column. Code that predates it and a database without it both keep working: the presence write skips a missing table, and the
-- Stripe event type is written by a separate best-effort UPDATE after the webhook's own transaction has committed.
--
-- user_presence              when each login was last active (for "Online now" / "Active in the last 15 minutes"). Written from the
--                            existing "still here" ping, at most once every 5 minutes per session, and once at sign-in. A table of its own,
--                            so nothing that reads users changes.
-- stripe_events.event_type   the Stripe event type ("customer.subscription.updated"), for the System health tab. NULL for events applied
--                            before this column existed.

CREATE TABLE IF NOT EXISTS user_presence (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  last_seen_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS user_presence_last_seen_idx ON user_presence (last_seen_at);

ALTER TABLE stripe_events ADD COLUMN IF NOT EXISTS event_type text;
