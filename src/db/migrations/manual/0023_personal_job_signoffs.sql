-- Standalone Interpreter toolkit, Slice J (on-site sign-off for personal jobs). Applied by hand like 0006 to 0022, AFTER 0022 (a frozen copy
-- refers to interpreter_invoice_lines): to terpdesk_demo first, and to production together with 0021 and 0022 at the Interpreter Pro cutover,
-- only when the owner asks (npx tsx scripts/apply-migration.mjs 0023_personal_job_signoffs <database> --yes). Idempotent and additive: TWO
-- NEW tables and one trigger function, no change to any existing table, so code that predates it, and a database without it, keep working
-- (no sign-offs are shown; capturing one says "not set up yet").
--
-- Private to the interpreter. No agency view, query, email or audit row ever carries a signer's name, a signature or a job's label.
--
-- interpreter_job_signoffs           one per personal job: the organization staff member's printed name and drawn signature, the interpreter's
--                                    signature and optional printed name, the server's time, and a copy of the hours that were confirmed.
--                                    Never updated (the trigger below): it is removed and taken again, never edited.
-- interpreter_invoice_line_signoffs  the copy frozen onto an invoice line at "Mark sent", so a sent, paid or void invoice prints the same
--                                    sign-off whatever later happens to the job or its sign-off. Never updated either.
-- Signatures are PNGs as base64 text (Phase 14's limits: 64 to 300,000 bytes, so 88 to 400,000 characters).

CREATE TABLE IF NOT EXISTS interpreter_job_signoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interpreter_id uuid NOT NULL REFERENCES interpreters(id) ON DELETE CASCADE,
  personal_job_id uuid NOT NULL UNIQUE REFERENCES interpreter_personal_jobs(id) ON DELETE CASCADE,
  signer_name varchar(100) NOT NULL CHECK (length(btrim(signer_name)) >= 2),
  signer_png text NOT NULL CHECK (length(signer_png) BETWEEN 88 AND 400000),
  interpreter_name varchar(100) NOT NULL DEFAULT '',
  interpreter_png text NOT NULL CHECK (length(interpreter_png) BETWEEN 88 AND 400000),
  signed_at timestamptz NOT NULL DEFAULT now(),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  break_minutes smallint NOT NULL,
  time_zone text NOT NULL,
  setting varchar(40) NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS interpreter_job_signoffs_interpreter_idx ON interpreter_job_signoffs (interpreter_id);

CREATE TABLE IF NOT EXISTS interpreter_invoice_line_signoffs (
  line_id uuid PRIMARY KEY REFERENCES interpreter_invoice_lines(id) ON DELETE CASCADE,
  signer_name varchar(100) NOT NULL CHECK (length(btrim(signer_name)) >= 2),
  signer_png text NOT NULL CHECK (length(signer_png) BETWEEN 88 AND 400000),
  interpreter_name varchar(100) NOT NULL DEFAULT '',
  interpreter_png text NOT NULL CHECK (length(interpreter_png) BETWEEN 88 AND 400000),
  signed_at timestamptz NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  break_minutes smallint NOT NULL,
  time_zone text NOT NULL,
  setting varchar(40) NOT NULL DEFAULT ''
);

CREATE OR REPLACE FUNCTION refuse_signoff_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'sign-offs cannot be changed';
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'interpreter_job_signoffs_no_update') THEN
    CREATE TRIGGER interpreter_job_signoffs_no_update BEFORE UPDATE ON interpreter_job_signoffs FOR EACH ROW EXECUTE FUNCTION refuse_signoff_update();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'interpreter_invoice_line_signoffs_no_update') THEN
    CREATE TRIGGER interpreter_invoice_line_signoffs_no_update BEFORE UPDATE ON interpreter_invoice_line_signoffs FOR EACH ROW EXECUTE FUNCTION refuse_signoff_update();
  END IF;
END;
$$;
