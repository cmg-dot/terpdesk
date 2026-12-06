# Personal rate cards and direct-client invoicing (Slice I): design

Date: 2026-12-06. Branch `feat/personal-invoicing` (off `main` at `e0da46d`). Scope and answers confirmed by the owner the same day. Route: `/my-work/invoices`. Interpreter Pro feature.

## Intent

A standalone interpreter who works for payers outside any agency can keep a private rate card per payer and turn their own personal jobs into numbered, frozen PDF invoices, with no spreadsheet and no free-text line items. This is the "invoicing" half of the Pro promise (personal jobs, expenses, glossary, CEUs, calendar feed, open-times links, invoices).

## Goals, non-goals, anti-goals

- Goals: private payer rate cards; invoices built only from the interpreter's own personal jobs; whole-cent arithmetic that adds up exactly; sequential numbers; a PDF that never changes after it is sent.
- Non-goals (v1): emailing invoices from the app, travel time, cancellation fees, flat fees, sales tax, EIN, SSN or any tax identifier, individual (consumer) payers, partial payments, credit notes, recurring invoices, payment collection.
- Anti-goals: anything that touches agency billing or agency rates; an invoice that carries a client's name or a job label; a way to bill one job twice.

## Constraints

- **Agency separation.** No change to `src/lib/billing`, `agency_*` tables or `interpreter_profiles.state_rate`, `non_state_rate`, `king_county_rate` (AGENCY-ONLY). No agency page, query or import touches invoicing; a source-scan test proves it, like `tests/subscription/agencyPaths.test.ts`.
- **Privacy (`security.md`).** All new tables are private to the interpreter. Audit rows carry ids only: never a payer, address, amount or label. Logs carry codes only.
- **Migration.** `0022_interpreter_invoicing.sql`, additive and idempotent, four new tables, no change to an existing table. Applied by hand: `terpdesk_demo` first, production only when asked, with `scripts/apply-migration.mjs`. A database without it must not break any other page: every invoicing read treats a missing table (42P01, `isMissingTable`) as "not set up yet"; the personal-job lock (below) fails open.
- **Pro.** Gated by the existing entitlement (`proLockMessage`, `ProProvider`). With Pro off, nothing is gated. Behaviour when lapsed is in "Pro and lapsed interpreters".
- No em-dashes in interpreter-facing copy. Files at most about 300 lines. No `any`.

## Approaches considered

- **A (chosen): frozen snapshot rows, PDF drawn on demand.** The invoice and its lines hold every printed value; the PDF is rebuilt from them each time and is identical. Nothing is stored in S3, so no new file store and no PHI at rest beyond rows.
- B: store the PDF bytes at "Mark sent". Needs a file store, retention and access rules for a document sent to a third party, and gains nothing a deterministic render does not.
- C: a `payer_id` column on personal jobs. Rejected by the owner: it alters the 0014 table and ties a job to one payer for life. The payer is chosen on the invoice instead.

## Data model (migration 0022)

All amounts are whole US cents (integers). All tables `ON DELETE CASCADE` from `interpreters`.

1. **`interpreter_invoice_settings`** (one row per interpreter): `business_name` (100), `address` (300, line breaks allowed, up to 5 lines), `contact` (150, email or phone line), `payment_instructions` (300), `next_number` integer, at least 1, default 1.
2. **`interpreter_payers`** (the rate card): `name` (100, not blank), `address` (300), `reference` (40, optional, e.g. a vendor number), `hourly_cents` 1 to 100000, `minimum_minutes` one of 0, 30, 60, 90, 120, 180, 240, `rounding_minutes` one of 1, 15, 30, 60, `mileage_rate_tenths` integer 0 to 1000 (tenths of a cent per mile, so 72.5 cents is 725; 0 means no mileage billed), `terms` one of `due_on_receipt`, `net_15`, `net_30`, `net_45`, `net_60`, `archived_at`. Names are unique per interpreter among unarchived payers, ignoring case.
3. **`interpreter_invoices`**: `payer_id` (plain reference, NO ACTION, so a payer with invoices cannot be deleted), `status` one of `draft`, `sent`, `paid`, `void`, `number` (unique per interpreter, null for a draft), `invoice_date`, `due_date`, `paid_on` (dates), `sent_at`, `voided_at`, `service_cents`, `mileage_cents`, `total_cents` (1 to 10,000,000), and the frozen copies, null only while a draft and required once sent (a CHECK): payer name, address, reference; business name, address, contact, payment instructions; hourly cents, minimum, rounding, mileage tenths, terms.
4. **`interpreter_invoice_lines`**: `invoice_id` (cascade), `personal_job_id` (`ON DELETE SET NULL`, so the snapshot survives a deleted job), `counts` boolean default true, `position`, `starts_at`, `ends_at`, `time_zone`, `setting` (the job's fixed setting or empty), `worked_minutes`, `billed_minutes`, `service_cents`, `counted_miles_tenths`, `mileage_cents`, `amount_cents`. A partial unique index on `personal_job_id` where `counts` and the id is not null makes billing one job twice impossible, even by two tabs racing.

No line has a description, label or note: a line is always a job.

## The arithmetic (one pure module, `src/lib/invoicing/`)

For each job: `worked` is the job's worked minutes (minutes between start and end, less the break: `workedMinutes` in `lib/personalJobs.ts`). A job with 0 worked minutes cannot be invoiced.
- `billed = ceilToStep(max(worked, minimum_minutes), rounding_minutes)` (the same order as agency billing: minimum first, then rounding up).
- `service_cents = minutesAmount(billed, hourly_cents)` (existing helper, rounds to the cent).
- `mileage_cents = floor((2 * miles_tenths * rate_tenths + 100) / 200)`, integer arithmetic, half rounds up. `miles_tenths` is the job's counted miles (round trips doubled) in tenths; no miles or no rate gives 0.
- `amount_cents = service_cents + mileage_cents`. Invoice totals are plain sums of line cents (`sumCents`): no rounding at the total, so the printed lines always add up exactly.

## Status rules

| From | To | Rule |
|---|---|---|
| (new) | `draft` | choose a payer, tick jobs; the draft reserves them |
| `draft` | `sent` ("Mark sent") | needs business name and address; assigns the next number atomically; sets the invoice date (today in the interpreter's zone) and due date from terms; freezes payer, business and rate copies; recomputes every line from the payer's terms as they are now, then they never change |
| `sent` | `paid` | a paid date, today by default, not in the future and not before the invoice date |
| `paid` | `sent` | undo; clears the paid date |
| `sent` | `void` | releases the jobs (`counts` false); the number is kept, never reused |
| `draft` | (deleted) | removes it and frees its jobs |

`paid` cannot be voided directly. Sending twice, or two tabs sending, assigns one number: the update is conditioned on `status = 'draft'`. Numbers print as `INV-0001`, four digits at least.

## Eligible jobs

The interpreter's own, ended (`ends_at` in the past), more than 0 worked minutes, and not on a live (`counts`) line. A cap of 100 lines per invoice. A draft's payer and jobs can be changed freely; amounts are computed live from the payer's current terms.

## Invoiced jobs are locked

A personal job that is on a live line (draft, sent or paid) cannot be edited or deleted: `savePersonalJob` and `deletePersonalJob` refuse with "This job is on invoice INV-0003. Void the invoice to change it" (for a draft: "This job is on a draft invoice. Remove it from the draft to change it"). The check fails open when the invoicing table is missing. The Jobs tab shows an "Invoiced" badge with the number.

## Pro and lapsed interpreters

| Action | Pro on and entitled, or Pro off | Lapsed |
|---|---|---|
| View invoices, payers, settings | yes | yes |
| Download a PDF | yes | yes |
| Mark `sent` to `paid`, undo `paid` to `sent` | yes | yes (owner's ruling: income records stay accurate) |
| Delete a draft | yes | yes (deletes stay open, as elsewhere) |
| Create or edit a draft, create or edit a payer or the business details, archive a payer | yes | no |
| Mark sent, void | yes | no |

## Payers and privacy

The payer form says: "Organizations or businesses only. Do not enter individual consumer names." (my call on enforcement: the server also refuses a name that contains an email address, link, phone number or a run of 4 or more digits; it does not require the name to "look like" an organization, which `sanitizeOrganization` does for email and which would wrongly reject small businesses). A line shows the job's date, times in the job's own zone, setting (always one of the fixed list or empty), hours billed, rate, and miles. It never shows the private job label, a place, a client or a note. The business details and payment instructions are the interpreter's own free text, with the same "no client names" helper.

## The PDF

Drawn on demand with `pdf-lib` from the frozen rows, US Letter, multiple pages when needed, using the text helpers in `src/lib/verificationPdf/text.ts` (characters the font cannot draw become "?" so the PDF never fails). Header: INVOICE, number, date, due date, terms; From and Bill to blocks; one table (date, time, setting, hours billed, rate, miles, amount); totals; payment instructions. No letterhead of any agency. `GET /api/my-work/invoices/[id]/pdf`: interpreter session only, scoped to the owner, one identical bare 404 for unknown, foreign or draft ids (a draft shows an on-screen preview, never a numbered PDF), `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, a filename with the number only (`invoice-INV-0003.pdf`), and an audit row (`personal_invoice_downloaded`, id only).

## Screens (`/my-work/invoices`, linked from the My work tabs)

List (filter by status, totals outstanding and paid) with "New invoice"; new and edit draft (payer picker, "Add payer", eligible jobs with checkboxes, live amounts, Save draft); invoice detail (preview, Mark sent, Download PDF, Mark paid, Void, Delete draft); payers and business details. All at 1280px and 390px. A missing table shows "Invoices are not set up on this database yet. Please check back soon."

## Edge cases the design handles

Daylight-saving and overnight jobs (each line uses its job's own zone); a payer with invoices can only be archived; archiving never alters a sent invoice; a rate change never touches a sent invoice; lapsed in the middle of a draft (read-only, deletable); two tabs racing to send or to add the same job (database, not the page, decides); jobs with no miles or no mileage rate bill no mileage; hourly rate of one cent and the maximum; an invoice over the $100,000 cap is refused with a message; deleting an interpreter removes everything by cascade.

## Tests the plan must contain

Pure math (minimum, rounding steps, half-cent mileage, sums), status machine and Pro matrix (including lapsed `sent`/`paid`), double-billing prevented, numbering atomic and gapless across deleted drafts and kept across voids, locked jobs (and fail-open without the table), agency-isolation source scan, migration shape, PDF bytes parse and contain the number and no label, download route auth and identical 404, component rendering at both widths in the browser on `terpdesk_demo`.

## Left to the builder

File and component split, exact copy (within the rules above), PDF typography, and the page and test layout.
