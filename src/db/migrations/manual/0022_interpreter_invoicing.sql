-- Standalone Interpreter toolkit, Slice I (personal rate cards and direct-client invoices). Applied by hand like 0006 to 0021: to terpdesk_demo
-- first, and to production only when the owner asks (npx tsx scripts/apply-migration.mjs 0022_interpreter_invoicing <database> --yes), AFTER
-- 0014 (a line refers to interpreter_personal_jobs). Idempotent and additive: FOUR NEW tables, no change to any existing table, so code that
-- predates it, and a database without it, keep working (the invoices pages say "not set up yet"; the personal-job lock fails open).
--
-- Private to the interpreter. No agency view, query, email or audit row ever carries a payer, an address, an amount or a line. Nothing here
-- touches agency billing (agency_* tables) or the agency-set rates on interpreter_profiles.
--
-- interpreter_invoice_settings  one row per interpreter: who the invoices are from, and the next invoice number (assigned when SENT, so a
--                               deleted draft leaves no gap; a void keeps its number).
-- interpreter_payers            a payer's rate card. Organizations only (the form says so). Archived, never deleted, once it has invoices.
--   hourly_cents          whole US cents per hour, 1 to 100000.
--   minimum_minutes       billed time is never less than this (0 = none).
--   rounding_minutes      billed time is rounded UP to a multiple of this.
--   mileage_rate_tenths   TENTHS of a cent per mile (725 = 72.5 cents); 0 = no mileage billed.
-- interpreter_invoices          draft, sent, paid, void. The frozen copies (payer, business, rates, number, dates) are null only while a
--                               draft and are required by a check once sent, so a sent invoice can always be drawn without any other table.
-- interpreter_invoice_lines     one line per personal job, with every printed value copied in. personal_job_id is SET NULL when the job goes,
--                               so the invoice survives. `counts` is false once the invoice is void; a partial unique index lets a job sit
--                               on only one counting line, whatever two tabs do at once. There is no description column: a line is a job.

CREATE TABLE IF NOT EXISTS interpreter_invoice_settings (
  interpreter_id uuid PRIMARY KEY REFERENCES interpreters(id) ON DELETE CASCADE,
  business_name varchar(100) NOT NULL DEFAULT '',
  address varchar(300) NOT NULL DEFAULT '',
  contact varchar(150) NOT NULL DEFAULT '',
  payment_instructions varchar(300) NOT NULL DEFAULT '',
  next_number integer NOT NULL DEFAULT 1 CHECK (next_number >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS interpreter_payers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interpreter_id uuid NOT NULL REFERENCES interpreters(id) ON DELETE CASCADE,
  name varchar(100) NOT NULL CHECK (length(btrim(name)) > 0),
  address varchar(300) NOT NULL DEFAULT '',
  reference varchar(40) NOT NULL DEFAULT '',
  hourly_cents integer NOT NULL CHECK (hourly_cents BETWEEN 1 AND 100000),
  minimum_minutes smallint NOT NULL DEFAULT 0 CHECK (minimum_minutes IN (0, 30, 60, 90, 120, 180, 240)),
  rounding_minutes smallint NOT NULL DEFAULT 15 CHECK (rounding_minutes IN (1, 15, 30, 60)),
  mileage_rate_tenths integer NOT NULL DEFAULT 0 CHECK (mileage_rate_tenths BETWEEN 0 AND 1000),
  terms varchar(20) NOT NULL DEFAULT 'net_30' CHECK (terms IN ('due_on_receipt', 'net_15', 'net_30', 'net_45', 'net_60')),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS interpreter_payers_name_idx ON interpreter_payers (interpreter_id, lower(name)) WHERE archived_at IS NULL;

CREATE TABLE IF NOT EXISTS interpreter_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  interpreter_id uuid NOT NULL REFERENCES interpreters(id) ON DELETE CASCADE,
  -- No ON DELETE clause on purpose: a payer that has invoices cannot be deleted (it is archived).
  payer_id uuid NOT NULL REFERENCES interpreter_payers(id),
  status varchar(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sent', 'paid', 'void')),
  number integer CHECK (number >= 1),
  invoice_date date,
  due_date date,
  paid_on date,
  sent_at timestamptz,
  voided_at timestamptz,
  service_cents integer NOT NULL CHECK (service_cents >= 0),
  mileage_cents integer NOT NULL CHECK (mileage_cents >= 0),
  total_cents integer NOT NULL CHECK (total_cents BETWEEN 1 AND 10000000),
  -- Frozen when sent (null while a draft).
  payer_name varchar(100),
  payer_address varchar(300),
  payer_reference varchar(40),
  from_name varchar(100),
  from_address varchar(300),
  from_contact varchar(150),
  payment_instructions varchar(300),
  rate_hourly_cents integer,
  rate_minimum_minutes smallint,
  rate_rounding_minutes smallint,
  rate_mileage_tenths integer,
  terms varchar(20) CHECK (terms IN ('due_on_receipt', 'net_15', 'net_30', 'net_45', 'net_60')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (total_cents = service_cents + mileage_cents),
  CHECK (status = 'draft' OR (
    number IS NOT NULL AND invoice_date IS NOT NULL AND due_date IS NOT NULL AND sent_at IS NOT NULL
    AND payer_name IS NOT NULL AND payer_address IS NOT NULL AND payer_reference IS NOT NULL
    AND from_name IS NOT NULL AND from_address IS NOT NULL AND from_contact IS NOT NULL AND payment_instructions IS NOT NULL
    AND rate_hourly_cents IS NOT NULL AND rate_minimum_minutes IS NOT NULL AND rate_rounding_minutes IS NOT NULL
    AND rate_mileage_tenths IS NOT NULL AND terms IS NOT NULL)),
  CHECK ((status = 'paid') = (paid_on IS NOT NULL)),
  CHECK ((status = 'void') = (voided_at IS NOT NULL))
);

CREATE UNIQUE INDEX IF NOT EXISTS interpreter_invoices_number_idx ON interpreter_invoices (interpreter_id, number) WHERE number IS NOT NULL;
CREATE INDEX IF NOT EXISTS interpreter_invoices_interpreter_idx ON interpreter_invoices (interpreter_id, created_at DESC);

CREATE TABLE IF NOT EXISTS interpreter_invoice_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL REFERENCES interpreter_invoices(id) ON DELETE CASCADE,
  personal_job_id uuid REFERENCES interpreter_personal_jobs(id) ON DELETE SET NULL,
  counts boolean NOT NULL DEFAULT true,
  position smallint NOT NULL CHECK (position >= 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  time_zone text NOT NULL,
  setting varchar(40) NOT NULL DEFAULT '',
  worked_minutes integer NOT NULL CHECK (worked_minutes >= 1),
  billed_minutes integer NOT NULL CHECK (billed_minutes >= 1),
  service_cents integer NOT NULL CHECK (service_cents >= 0),
  counted_miles_tenths integer NOT NULL DEFAULT 0 CHECK (counted_miles_tenths >= 0),
  mileage_cents integer NOT NULL DEFAULT 0 CHECK (mileage_cents >= 0),
  amount_cents integer NOT NULL CHECK (amount_cents >= 1),
  CHECK (amount_cents = service_cents + mileage_cents)
);

CREATE UNIQUE INDEX IF NOT EXISTS interpreter_invoice_lines_position_idx ON interpreter_invoice_lines (invoice_id, position);
CREATE UNIQUE INDEX IF NOT EXISTS interpreter_invoice_lines_job_idx ON interpreter_invoice_lines (personal_job_id) WHERE counts AND personal_job_id IS NOT NULL;
