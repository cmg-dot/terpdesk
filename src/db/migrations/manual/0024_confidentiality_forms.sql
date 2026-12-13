-- Phase 41, Batch 3: the six-monthly HIPAA / HCA confidentiality agreement. Applied by hand like 0006 to 0023, AFTER 0023, to a throwaway or
-- demo database first, and to production only when the owner asks (npx tsx scripts/apply-migration.mjs 0024_confidentiality_forms <database> --yes).
-- Idempotent and additive: THREE NEW tables and one trigger function, no change to any existing table, so code that predates it, and a
-- database without it, keep working (no badge, no card; the Settings card says it is not set up yet).
--
-- confidentiality_form_versions    each published text: title, body, the SHA-256 of the exact text, whether it starts at the next period
--                                  ('next_cycle', the default) or at once ('immediate'), the period it applies from, and who published it.
--                                  Never updated or deleted (the trigger below): a new text is a new row.
-- confidentiality_form_signatures  each signature: the interpreter, the version and the period (YYYY-H1 = Jan 1 to Jun 30, YYYY-H2 = Jul 1 to
--                                  Dec 31, agency time), a copy of the text's hash, the typed full name, the server's time, and the IP address
--                                  and browser it came from. Never updated or deleted, and kept when the interpreter leaves the roster (no
--                                  cascade: removing a shadow profile that has a row falls back to revoking it, as job history already does).
-- confidentiality_reminders        the daily reminder's once-per-interpreter, period and version claim; deleted again when the send fails.

CREATE TABLE IF NOT EXISTS confidentiality_form_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL,
  title varchar(200) NOT NULL CHECK (length(btrim(title)) >= 3),
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 20 AND 50000),
  text_sha256 char(64) NOT NULL CHECK (text_sha256 ~ '^[0-9a-f]{64}$'),
  effect varchar(12) NOT NULL CHECK (effect IN ('next_cycle', 'immediate')),
  effective_period char(7) NOT NULL CHECK (effective_period ~ '^[0-9]{4}-H[12]$'),
  -- A plain id, not a foreign key: ON DELETE SET NULL would be an UPDATE of a locked row, so deleting a staff login would fail. The name
  -- below is the record that lasts.
  published_by uuid,
  published_by_name varchar(200) NOT NULL DEFAULT '',
  published_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS confidentiality_form_versions_agency_idx ON confidentiality_form_versions (agency_id, published_at);

CREATE TABLE IF NOT EXISTS confidentiality_form_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL,
  interpreter_id uuid NOT NULL REFERENCES interpreters(id),
  form_version_id uuid NOT NULL REFERENCES confidentiality_form_versions(id),
  period_key char(7) NOT NULL CHECK (period_key ~ '^[0-9]{4}-H[12]$'),
  text_sha256 char(64) NOT NULL CHECK (text_sha256 ~ '^[0-9a-f]{64}$'),
  typed_name varchar(120) NOT NULL CHECK (length(btrim(typed_name)) >= 2),
  agreed_at timestamptz NOT NULL DEFAULT now(),
  ip_address varchar(64) NOT NULL DEFAULT '',
  user_agent varchar(400) NOT NULL DEFAULT '',
  UNIQUE (interpreter_id, period_key, form_version_id)
);

CREATE INDEX IF NOT EXISTS confidentiality_form_signatures_period_idx ON confidentiality_form_signatures (agency_id, period_key);

CREATE TABLE IF NOT EXISTS confidentiality_reminders (
  interpreter_id uuid NOT NULL REFERENCES interpreters(id) ON DELETE CASCADE,
  period_key char(7) NOT NULL CHECK (period_key ~ '^[0-9]{4}-H[12]$'),
  form_version_id uuid NOT NULL REFERENCES confidentiality_form_versions(id),
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (interpreter_id, period_key, form_version_id)
);

CREATE OR REPLACE FUNCTION refuse_confidentiality_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'confidentiality records cannot be changed';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'confidentiality_form_versions_no_change') THEN
    CREATE TRIGGER confidentiality_form_versions_no_change BEFORE UPDATE OR DELETE ON confidentiality_form_versions FOR EACH ROW EXECUTE FUNCTION refuse_confidentiality_change();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'confidentiality_form_signatures_no_change') THEN
    CREATE TRIGGER confidentiality_form_signatures_no_change BEFORE UPDATE OR DELETE ON confidentiality_form_signatures FOR EACH ROW EXECUTE FUNCTION refuse_confidentiality_change();
  END IF;
END;
$$;
