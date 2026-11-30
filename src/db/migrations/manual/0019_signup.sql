-- Slice G, verified sign-up and join codes. Applied by hand like 0006 to 0018: to terpdesk_demo first, and to production only when the
-- owner asks, BEFORE the code that uses it is deployed. Idempotent and additive: THREE NEW tables and their indexes, no change to any
-- existing table, so older code keeps working. Newer code without these tables says sign-up and joining are not available yet.
--
-- interpreter_signups     a request to sign up. Nothing else exists until the emailed link is confirmed. Rows older than 7 days are
--                         deleted by the server. Only the SHA-256 of the link token and an HMAC of the IP address are stored.
-- agency_join_codes       the code an interpreter types to ask to join an agency. Only its SHA-256 and last four characters are kept.
-- user_terms_acceptances  which version of the Terms an account agreed to, and when.

CREATE TABLE IF NOT EXISTS interpreter_signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email varchar(255) NOT NULL,
  name varchar(100) NOT NULL,
  phone varchar(20) NOT NULL,
  token_hash char(64) UNIQUE,
  expires_at timestamptz,
  ip_hash char(64) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((token_hash IS NULL) = (expires_at IS NULL))
);

CREATE INDEX IF NOT EXISTS interpreter_signups_email_created_idx ON interpreter_signups (email, created_at);
CREATE INDEX IF NOT EXISTS interpreter_signups_ip_created_idx ON interpreter_signups (ip_hash, created_at);

CREATE TABLE IF NOT EXISTS agency_join_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL,
  code_hash char(64) NOT NULL UNIQUE,
  code_hint char(4) NOT NULL,
  created_by_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS agency_join_codes_active_idx ON agency_join_codes (agency_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS user_terms_acceptances (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  terms_version varchar(40) NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, terms_version)
);
