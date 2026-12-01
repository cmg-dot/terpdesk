-- Slice H, open-times share links. Applied by hand like 0006 to 0019: to terpdesk_demo first, and to production only when the owner
-- asks. Idempotent and additive: ONE NEW table and one index, no change to any existing table, so code that predates it, and a database
-- without it, keep working (the Calendar card says "not set up yet" and a share address answers its ordinary not-available page). It
-- depends only on interpreters, so it may be applied before or after 0019.
--
-- availability_share_links   up to five links per interpreter (the limit is enforced by the server) showing only their open times.
--   label            the interpreter's own note about who has the link, 60 characters. Never shown on the shared page or audited.
--   token_hash       SHA-256 (hex) of the secret in the address. The secret is shown once and never stored, logged or audited
--                    (security.md 3).
--   expires_at       required: 7, 30 or 90 days after creation.
--   revoked_at       set = the address answers as not available from then on. The row is kept.
--   last_viewed_at   when the page was last opened (link previews count).
--   window_started_at, window_count   the per-link view limit (60 an hour), counted in ONE statement, as the calendar feed does.

CREATE TABLE IF NOT EXISTS availability_share_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interpreter_id uuid NOT NULL REFERENCES interpreters(id) ON DELETE CASCADE,
  label varchar(60) NOT NULL CHECK (length(btrim(label)) > 0),
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  last_viewed_at timestamptz,
  window_started_at timestamptz,
  window_count integer NOT NULL DEFAULT 0 CHECK (window_count >= 0),
  CHECK (expires_at > created_at)
);

CREATE INDEX IF NOT EXISTS availability_share_links_interpreter_idx ON availability_share_links (interpreter_id, created_at);
