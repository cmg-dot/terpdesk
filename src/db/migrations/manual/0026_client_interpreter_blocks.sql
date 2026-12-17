-- Client conflict / do-not-assign list (Josie's item 3, 2026-12-18). Applied by hand like 0006 to 0025: to a local or demo database first,
-- and to production only when the owner asks (node scripts/apply-migration.mjs 0026_client_interpreter_blocks <database> --yes).
-- Idempotent and additive: ONE NEW table and ONE NEW index. 0024 is unrelated and stays held. Code that predates it and a database
-- without it both keep working: every read of the new table is best-effort and answers "no conflicts" when the table is missing.
--
-- client_interpreter_blocks   an interpreter who must not be assigned to one client, by the client's WA # (ProviderOne), as the agency
--                             saved it on its jobs (normalized: upper case, no spaces or hyphens). Warn-only in the app. The reason is a
--                             fixed code, never free text, so no client detail can be written into it. AGENCY ONLY: never shown to
--                             interpreters, never in an email, and the WA # is never written to a log.
-- requests_provider_one_idx   the "same WA # as a previous job" lookup (name and date of birth), which reads intake.providerOneNumber.

CREATE TABLE IF NOT EXISTS client_interpreter_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agency_id text NOT NULL,
  provider_one text NOT NULL,
  interpreter_id uuid NOT NULL REFERENCES interpreters(id) ON DELETE CASCADE,
  reason text CHECK (reason IN ('conflict_of_interest', 'client_preference', 'agency_decision', 'other')),
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT client_interpreter_blocks_unique UNIQUE (agency_id, provider_one, interpreter_id)
);

CREATE INDEX IF NOT EXISTS client_interpreter_blocks_client_idx ON client_interpreter_blocks (agency_id, provider_one);
CREATE INDEX IF NOT EXISTS client_interpreter_blocks_interpreter_idx ON client_interpreter_blocks (interpreter_id);

CREATE INDEX IF NOT EXISTS requests_provider_one_idx ON requests ((data #>> '{intake,providerOneNumber}'));
