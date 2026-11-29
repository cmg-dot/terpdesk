-- Standalone Interpreter toolkit, slice F (Expenses on /my-work). Applied by hand like 0006 to 0017: to terpdesk_demo first, and to
-- production only when asked, AFTER 0014 (the personal-job link refers to interpreter_personal_jobs). Idempotent and additive: ONE NEW table
-- and one index, no change to any existing table's columns, so code that predates it, and a database without it, keep working (the Expenses
-- tab says "not set up yet", the export answers 503, and the Jobs tab is unaffected).
--
-- Private to the interpreter: no agency view, email or audit row ever carries a description, an amount or the link to a job.
--
-- interpreter_expenses   what an interpreter spent on their work, for their own tax-year records
--   spent_on          the calendar date (not in the future: checked by the server)
--   category          one of five fixed keys (src/lib/validation/expense.ts)
--   amount_cents      whole US cents, 1 to 10,000,000 ($100,000); no refunds or negatives
--   description       vendor or description, 80 characters; the form says "No client names or PHI"
--   personal_job_id   optional: one of the interpreter's own personal jobs; SET NULL when that job is deleted
--   request_id        optional: an agency job they accepted; SET NULL when the job is deleted. At most one of the two links.
-- No receipts or files, on purpose: nothing here touches agency-shared storage.

CREATE TABLE IF NOT EXISTS interpreter_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interpreter_id uuid NOT NULL REFERENCES interpreters(id) ON DELETE CASCADE,
  spent_on date NOT NULL CHECK (spent_on >= DATE '2000-01-01'),
  category varchar(20) NOT NULL CHECK (category IN ('parking_tolls', 'ceu_training', 'equipment', 'dues_insurance', 'other')),
  amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 1 AND 10000000),
  description varchar(80) NOT NULL CHECK (length(btrim(description)) > 0),
  personal_job_id uuid REFERENCES interpreter_personal_jobs(id) ON DELETE SET NULL,
  request_id uuid REFERENCES requests(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (personal_job_id IS NULL OR request_id IS NULL)
);

CREATE INDEX IF NOT EXISTS interpreter_expenses_interpreter_spent_idx ON interpreter_expenses (interpreter_id, spent_on DESC);
