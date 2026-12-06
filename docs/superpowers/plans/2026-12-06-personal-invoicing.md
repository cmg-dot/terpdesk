# Personal Rate Cards and Direct-Client Invoicing (Slice I) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An interpreter keeps private payer rate cards and turns their own personal jobs into numbered, frozen, whole-cent PDF invoices (Draft, Sent, Paid, Void) at `/my-work/invoices`, with no free-text lines and no contact with agency billing.

**Architecture:** One additive migration (`0022`, four tables). All arithmetic is a pure module (`src/lib/invoicing/`), all rules (status machine, Pro matrix, eligibility) are pure, and the writes are thin store functions that take an `Exec` (a database or a transaction), as `src/lib/subscription/subscriptionStore.ts` does, so a test can stand in for the database. The PDF is drawn on demand from a pure layout built from the frozen rows. Atomic guarantees (one number per send, one live invoice per job) live in the database and are proved against real SQL on `terpdesk_demo`, because the fake-db harness cannot prove them.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Drizzle/postgres-js, zod, `pdf-lib`, node test runner with the fake-db harness `tests/availability/harness.ts` (`node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test <file>`), `renderToStaticMarkup`, playwright-core at `scratchpad/pw3`.

**Spec:** `docs/superpowers/specs/2026-12-06-personal-invoicing-design.md`

## Global Constraints

- No change to `src/lib/billing`, any `agency_*` table, or `interpreter_profiles` rates. No agency file imports `src/lib/invoicing`, `src/db/invoicingSchema` or the invoice actions (source-scan test, Task 9).
- Migration `0022_interpreter_invoicing.sql`: additive, idempotent, exactly four `CREATE TABLE IF NOT EXISTS`, no `ALTER TABLE`, no `DROP`. Applied by hand with `npx tsx scripts/apply-migration.mjs 0022_interpreter_invoicing terpdesk_demo --yes` (report-only without `--yes`). NEVER on production `postgres` in this plan. `tests/cutoverRunner.test.ts` stays limited to 0014 to 0020.
- Money is whole US cents (integers). Mileage rate is integer tenths of a cent per mile. Limits: hourly 1 to 100000 cents; minimum minutes in {0,30,60,90,120,180,240}; rounding minutes in {1,15,30,60}; mileage rate 0 to 1000 tenths; terms in {`due_on_receipt`,`net_15`,`net_30`,`net_45`,`net_60`}; 100 lines per invoice; invoice total 1 to 10,000,000 cents; 50 payers and 2000 invoices per interpreter.
- Every action starts with `requireInterpreter()` and scopes every query to that interpreter id; an id from the browser never widens it. Audit rows carry ids only (`details: invoiceId=...`), never a payer, address, amount or label. Logs carry codes only (`logError`).
- A missing table (`isMissingTable`, 42P01) is "not set up yet" for every invoicing read and write, and never breaks another page; the personal-job lock fails open.
- Pro matrix (spec): lapsed interpreters may view, download PDFs, mark `sent` to `paid`, undo `paid` to `sent`, and delete a draft. Create or edit a draft, payers, business details, archive a payer, mark sent and void are blocked with `PRO_LOCK_MESSAGE` (via `proLockMessage`). With Pro off nothing is gated.
- Copy: no em-dashes in interpreter-facing text. Payer form helper, exactly: `Organizations or businesses only. Do not enter individual consumer names.` Files at most about 300 lines, no `any`. Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- Two tabs sending the same draft assign one number and consume one counter value; two drafts racing for the same job: the second is refused by the unique index. Pinned in Task 4 (store, with a recording `Exec`) and proved on real SQL in Task 10.
- Changing a payer's rate after an invoice is sent changes nothing on that invoice or its PDF. Pinned in Task 4 and Task 7.
- A lapsed interpreter can mark `sent` paid and undo it but cannot send, void, create or edit. Pinned in Task 5 with one test per matrix row.
- A line whose job was later deleted (`personal_job_id` null) still renders on the PDF and in the preview from its own snapshot. Pinned in Task 7.
- A payer called "School District 123" is accepted; "Jane Doe jane@x.com", a phone number and a name with a run of 4 digits are refused with a message that says why. Pinned in Task 3.
- Archiving a payer that has draft invoices is refused (my ruling, see Task 5), so a draft can never be left pointing at an archived payer. Pinned in Task 5.

---

### Task 1: Migration 0022 and the Drizzle schema

**Files:**
- Create: `src/db/migrations/manual/0022_interpreter_invoicing.sql`
- Create: `src/db/invoicingSchema.ts`
- Test: `tests/invoicing/migration.test.ts`

**Interfaces:**
- Produces: Drizzle tables `interpreterInvoiceSettings`, `interpreterPayers`, `interpreterInvoices`, `interpreterInvoiceLines` and types `SelectPayer`, `SelectInvoice`, `SelectInvoiceLine`, `SelectInvoiceSettings`, exactly the columns and constraints in the spec's data model (snake_case in SQL, camelCase in Drizzle).

- [ ] **Step 1: Write the failing test** in the style of `tests/subscription/migration.test.ts`: the SQL has exactly four `CREATE TABLE IF NOT EXISTS` (`interpreter_invoice_settings`, `interpreter_payers`, `interpreter_invoices`, `interpreter_invoice_lines`) and no `ALTER TABLE` or `DROP`; each of the four references `interpreters(id) ON DELETE CASCADE` (the lines through `interpreter_invoices(id) ON DELETE CASCADE`); `personal_job_id ... REFERENCES interpreter_personal_jobs(id) ON DELETE SET NULL`; `payer_id` references payers with no `ON DELETE` clause; a partial unique index `ON interpreter_invoice_lines (personal_job_id) WHERE counts AND personal_job_id IS NOT NULL`; a unique index on `(interpreter_id, number) WHERE number IS NOT NULL`; CHECKs for status values, hourly range, the minimum and rounding option lists, mileage range, terms list, total 1 to 10000000 when not draft, and "frozen copies not null once status is not draft"; every column named in the SQL also appears quoted in `invoicingSchema.ts`.
- [ ] **Step 2: Run it.** Expected: FAIL (files missing).
- [ ] **Step 3: Write the SQL** (header comment states privacy, additive, apply order after 0014, and that nothing is shared with any agency) and **the Drizzle schema** (kept out of `schema.ts` on purpose, like `expenseSchema.ts`).
- [ ] **Step 4: Run it.** Expected: PASS. Also run `npx tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(invoicing): migration 0022 and schema`.

### Task 2: The arithmetic and the rules (pure)

**Files:**
- Create: `src/lib/invoicing/limits.ts`, `src/lib/invoicing/math.ts`, `src/lib/invoicing/rules.ts`
- Test: `tests/invoicing/math.test.ts`, `tests/invoicing/rules.test.ts`

**Interfaces:**
- Consumes: `ceilToStep`, `minutesAmount`, `sumCents` (`src/lib/billing/money`), `workedMinutes` and `PersonalJobView` (`src/lib/personalJobs`).
- Produces: in `limits.ts` the constants and option lists from Global Constraints plus `TERMS_LABELS: Record<PaymentTerms,string>` and `TERMS_DAYS: Record<PaymentTerms,number>`; in `math.ts`: `interface RateTerms { hourlyCents: number; minimumMinutes: number; roundingMinutes: number; mileageRateTenths: number }`, `billedMinutes(worked: number, t: RateTerms): number`, `mileageCents(milesTenths: number, rateTenths: number): number`, `interface LineAmounts { workedMinutes; billedMinutes; serviceCents; countedMilesTenths; mileageCents; amountCents }`, `lineAmounts(job: Pick<PersonalJobView,"startsAt"|"endsAt"|"breakMinutes"|"countedMiles">, t: RateTerms): LineAmounts | null` (null when worked is 0), `totalsOf(lines: LineAmounts[]): { serviceCents; mileageCents; totalCents }`, `formatInvoiceNumber(n: number): string`, `dueDateOf(invoiceDate: string, terms: PaymentTerms): string` (yyyy-MM-dd plus the terms' days, no time-zone arithmetic); in `rules.ts`: `type InvoiceStatus = "draft"|"sent"|"paid"|"void"`, `canTransition(from, to): boolean`, `type InvoiceAction = "createDraft"|"editDraft"|"deleteDraft"|"send"|"markPaid"|"undoPaid"|"void"|"savePayer"|"archivePayer"|"saveSettings"`, `lockedWhenLapsed(action): boolean`, `isInvoiceable(job: {endsAt: string; workedMinutes: number}, nowMs: number): boolean`.

- [ ] **Step 1: Write the failing tests.** `math`: 0 worked gives null; worked 20, minimum 60, step 15 gives billed 60; worked 61, minimum 0, step 15 gives 75; step 1 leaves 61; step 60 raises 61 to 120; minimum 90 with worked 100 and step 30 gives 120; `serviceCents` at 9500 cents per hour for 75 minutes is 11875 and for 1 minute at 9501 is 158 (`minutesAmount`); `mileageCents(125, 725)` (12.5 miles at 72.5 cents is 906.25) is 906, `mileageCents(5, 725)` (36.25) is 36, `mileageCents(1, 5)` (0.05) is 0 and `mileageCents(10, 5)` (exactly 0.5) is 1 (half rounds up), zero miles or zero rate gives 0; `totalsOf` is the plain sum (3 lines of 3333 give 9999, nothing re-rounded); `formatInvoiceNumber(1)` is `INV-0001`, 12345 is `INV-12345`; `dueDateOf("2026-12-31","net_30")` is `2027-01-30`, `due_on_receipt` is the same day, a leap day case `("2028-02-01","net_30")` is `2028-03-02`. `rules`: the transition table from the spec (draft to sent only; sent to paid and void; paid to sent; nothing else, including paid to void and void to anything); `lockedWhenLapsed` is false for `deleteDraft`, `markPaid`, `undoPaid` and true for every other action; `isInvoiceable` is false for a future end, for 0 worked minutes, true for an ended job with minutes.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** `mileageCents` uses integer half-up arithmetic only (`Math.floor((2*t*r+100)/200)`), never floating-point multiplication of dollars. `lineAmounts` takes counted miles as tenths by `Math.round(countedMiles*10)` (null counts as 0).
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoicing): whole-cent arithmetic, status rules and Pro matrix`.

### Task 3: Validation of what the forms send

**Files:**
- Create: `src/lib/validation/invoicing.ts`
- Test: `tests/invoicing/validation.test.ts`

**Interfaces:**
- Consumes: `parseCents` (`src/lib/validation/expense`), the option lists from `limits.ts`.
- Produces: `parsePayer(input: unknown): ParseResult<PayerValues>`, `parseSettings(input: unknown): ParseResult<SettingsValues>`, `parseDraft(input: unknown): ParseResult<{ payerId: string; jobIds: string[] }>`, `parsePaidOn(raw: unknown, invoiceDate: string, today: string): { ok: true; paidOn: string } | { ok: false; error: string }`, `parseMileageRateTenths(raw: string): number | null` ("0.725" is 725, "0.7", "72.5" cents are NOT accepted: the form takes dollars per mile with up to 3 decimals), `payerNameProblem(name: string): string | null`, where `ParseResult<T> = { ok: true; data: T } | { ok: false; error: string; fieldErrors: Record<string,string> }`; `PayerValues = { name; address; reference; hourlyCents; minimumMinutes; roundingMinutes; mileageRateTenths; terms }`; `SettingsValues = { businessName; address; contact; paymentInstructions }`.

- [ ] **Step 1: Write the failing tests.** Payer: the hourly field parses with `parseCents` ("95", "$95.00", "95.5" accepted; "0", "abc", "1000.01" refused with a field error); minimum and rounding only from their lists; terms only from the list; name required, 100 characters at most; `payerNameProblem` accepts "School District 123", "Acme Interpreting LLC", "Seattle Children's Hospital" and refuses "Jane Doe jane@example.com", "https://x.org", "(206) 555-0147", "206-555-0147", "Contract 20261234" with a message that names the reason (`Remove the email address or link.`, `Remove the phone number.`, `Remove numbers of 4 or more digits. Organizations only, no ID numbers.`), none of them mention the name typed; address up to 300 characters and 5 lines; reference up to 40. Settings: business name and address each required only when asked (`parseSettings` allows blanks; "Mark sent" checks them separately, Task 5); payment instructions 300; every field trimmed, control characters removed. `parseDraft`: a uuid payer and 1 to 100 unique uuid job ids; a 101st or a duplicate refused. `parsePaidOn`: a real date, not in the future, not before the invoice date. `parseMileageRateTenths`: "0.725" is 725, "0.70" is 700, "0" and "" are 0 (no mileage), "10" refused (over 1000 tenths).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with zod, one parse for the browser and the server, like `src/lib/validation/expense.ts`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoicing): validation for payers, business details, drafts and paid dates`.

### Task 4: The store (reads and the state-changing writes)

**Files:**
- Create: `src/lib/invoicing/store.ts` (reads), `src/lib/invoicing/writes.ts` (writes)
- Test: `tests/invoicing/store.test.ts`, `tests/invoicing/writes.test.ts`

**Interfaces:**
- Consumes: Task 1 tables, Task 2 math and rules, `Exec = Pick<typeof db,"select"|"insert"|"update"|"delete">` re-declared in `writes.ts`.
- Produces in `store.ts` (plain server code, every function takes `interpreterId` from the caller's session): `listInvoices(interpreterId): Promise<InvoiceSummary[]>`, `readInvoice(interpreterId, id): Promise<InvoiceDetail | null>` (invoice plus lines), `listPayers(interpreterId, { includeArchived }): Promise<PayerView[]>`, `readSettings(interpreterId): Promise<SettingsView | null>`, `eligibleJobs(interpreterId, nowMs): Promise<PersonalJobView[]>` (own jobs that are invoiceable and not on a live line; a job already on THIS draft is returned for editing via `eligibleJobs(interpreterId, nowMs, { includeDraftId })`), `invoicedJobLabels(interpreterId, jobIds): Promise<Record<string,string>>` (job id to `INV-0003` or `Draft`), `countLive(...)` helpers as needed. Produces in `writes.ts`: `saveDraft(exec, interpreterId, input: { draftId?: string; payerId: string; jobIds: string[]; now: Date }): Promise<SaveDraftOutcome>`, `sendInvoice(exec, interpreterId, id, today: string): Promise<SendOutcome>`, `setPaid(exec, interpreterId, id, paidOn: string | null): Promise<TransitionOutcome>` (a date marks paid, null undoes it), `voidInvoice(exec, interpreterId, id, now): Promise<TransitionOutcome>`, `deleteDraft(exec, interpreterId, id): Promise<TransitionOutcome>`, with outcomes as small tagged unions (`{ ok: true, ... } | { ok: false, reason: "not_found" | "wrong_status" | "job_taken" | "too_many" | "no_settings" | "payer_archived" | "total_range" }`).

- [ ] **Step 1: Write the failing tests** using a recording stand-in `Exec` (precedent: `tests/subscription/webhook.test.ts`), one test per behaviour: `saveDraft` computes each line from the payer's CURRENT terms and writes lines with `counts: true`, positions 0..n-1 and the job's own snapshot (times, zone, setting, minutes, cents), replaces the lines of an existing draft only when its status is `draft` and it is the interpreter's own, refuses 0 jobs, more than 100, a job that is not eligible, an archived payer, a total over 10,000,000 or under 1 cent; `sendInvoice` is conditioned on `status = 'draft'` and the interpreter id (the recorded `where` renders both), takes the number from `next_number` and increments it in the same transaction, writes the frozen payer, business and rate copies from the rows as they are now, recomputes the lines, sets `invoice_date` to `today` and `due_date` from the terms, and returns `no_settings` when business name or address is blank, `wrong_status` when not a draft; sending a second time returns `wrong_status` and consumed no number; `setPaid` only from `sent`, `paidOn` stored, undo only from `paid` and clears it; `voidInvoice` only from `sent`, sets `voided_at`, and flips every line's `counts` to false; `deleteDraft` only for a draft; a unique violation (code 23505 on the lines index) from `saveDraft` returns `job_taken`; changing the payer's `hourly_cents` after send leaves the stored invoice and lines untouched (no write to them is recorded). `store` reads: every query's rendered `where` contains the interpreter id parameter; `eligibleJobs` drops future, zero-minute and live-line jobs.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Transactions: the actions wrap `saveDraft`, `sendInvoice`, `voidInvoice` in `db.transaction`; `sendInvoice` locks the invoice row `FOR UPDATE` first, then takes the number with `UPDATE interpreter_invoice_settings SET next_number = next_number + 1 WHERE interpreter_id = $1 RETURNING next_number - 1`.
- [ ] **Step 4: Run both files and `npx tsc --noEmit`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoicing): store reads and the draft, send, paid, void writes`.

### Task 5: Server Actions with the Pro matrix

**Files:**
- Create: `src/app/actions/invoicePayers.ts`, `src/app/actions/invoiceSettings.ts`, `src/app/actions/invoices.ts`
- Test: `tests/invoicing/actions.test.ts`

**Interfaces:**
- Consumes: Tasks 2 to 4, `requireInterpreter`, `proLockMessage`, `writeAuditLog`, `isMissingTable`, `logError`.
- Produces (`"use server"`, every result `{ success: true, ... } | { success: false, error: string, fieldErrors?: Record<string,string> }`): `savePayer(input & { id?: string })`, `archivePayer(id)`, `deletePayer(id)` (only a payer with no invoices), `saveInvoiceSettings(input)`, `saveInvoiceDraft(input & { id?: string })`, `deleteInvoiceDraft(id)`, `sendInvoiceAction(id)`, `markInvoicePaid(id, paidOn)`, `undoInvoicePaid(id)`, `voidInvoiceAction(id)`, plus read helpers `getInvoicingOverview()` for the pages. Audit actions: `invoice_payer_saved`, `invoice_draft_saved`, `invoice_sent`, `invoice_paid`, `invoice_unpaid`, `invoice_voided`, `invoice_draft_deleted` (details `invoiceId=<id>` or `payerId=<id>` only).

- [ ] **Step 1: Write the failing tests** with the harness (session helpers `interpreter`, `agency`): a signed-out or agency session gets `Connect your interpreter profile ...`-style refusal and nothing is read; one test per Pro matrix row (lapsed via the same setup as `tests/subscription/guards.test.ts`): `markInvoicePaid`, `undoInvoicePaid`, `deleteInvoiceDraft` succeed when lapsed; `savePayer`, `archivePayer`, `saveInvoiceSettings`, `saveInvoiceDraft`, `sendInvoiceAction`, `voidInvoiceAction` return `PRO_LOCK_MESSAGE` and write nothing; with Pro off everything is allowed; a payer or invoice id that belongs to another interpreter (the store returns not found) answers one generic "could not be found" message; a bad uuid is the same message; a missing table answers `Invoices are not set up on this database yet. Please check back soon.`; `sendInvoiceAction` answers `Add your business name and address under Business details before sending.` for `no_settings`; `archivePayer` for a payer that has a draft answers `This payer has draft invoices. Send or delete them first.` and archives nothing; `deletePayer` refuses a payer with invoices (`Archive it instead.`); audit rows carry ids and never a name, address or amount; `markInvoicePaid` with a future date or one before the invoice date is a field error; payers and invoices over their caps (50, 2000) are refused with the limit named.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** each action as: guard, Pro check per `lockedWhenLapsed`, `parse*`, store call inside `db.transaction` where Task 4 says, audit, `revalidatePath("/my-work/invoices")` (and `/my-work` when jobs' invoiced state changes), generic failure message `We could not save that. Please try again.` on unexpected errors via `logError`.
- [ ] **Step 4: Run, then `npx tsc --noEmit` and `npm run lint`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoicing): server actions for payers, business details and invoices`.

### Task 6: Invoiced personal jobs are locked

**Files:**
- Modify: `src/app/actions/personalJobs.ts` (`savePersonalJob` update path, `deletePersonalJob`), `src/lib/myWorkData.ts`, `src/components/myWork/PersonalJobRow.tsx`, `src/components/myWork/PersonalJobsBoard.tsx` (data and badge only)
- Create: `src/lib/invoicing/lock.ts`
- Test: `tests/invoicing/lock.test.ts`

**Interfaces:**
- Produces: `jobInvoiceLock(interpreterId: string, jobId: string): Promise<{ label: string; draft: boolean } | null>` (null when the job is on no live line OR the invoicing table is missing, OR any read fails: fails open and logs by code only); `lockMessage(l): string` giving `This job is on invoice INV-0003. Void the invoice to change it.` or `This job is on a draft invoice. Remove it from the draft to change it.`; `MyWorkData` gains `invoiced: Record<string, string>` (job id to `INV-0003` or `Draft`), `{}` when unavailable.

- [ ] **Step 1: Write the failing tests:** `savePersonalJob` with an id and `deletePersonalJob` return the lock message and write nothing when the job is on a live line (draft, sent and paid), and proceed when the line is on a voided invoice (`counts` false) or no line exists; creating a new job is never blocked; with `errors[invoice_lines]` set to a 42P01 error, or any other read error, both proceed (fail open) and the second is logged by code; the lock check runs AFTER the Pro and ownership checks and BEFORE any write; `loadMyWork` returns `invoiced` and still returns `ok` when the invoicing table is missing; `PersonalJobRow` renders `Invoiced INV-0003` (or `Draft invoice`) and its Edit and Delete controls are absent for an invoiced job, present otherwise (`renderToStaticMarkup`, the existing `tests/myWork` style).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** `lock.ts` and wire it in. The extra read is one indexed query per call.
- [ ] **Step 4: Run `tests/invoicing/lock.test.ts` and the whole `tests/personalJobs` and `tests/myWork` folders.** Expected: PASS, unchanged results elsewhere.
- [ ] **Step 5: Commit** `feat(invoicing): jobs on a live invoice cannot be edited or deleted`.

### Task 7: The PDF and its download route

**Files:**
- Create: `src/lib/invoicing/layout.ts` (pure layout), `src/lib/invoicing/pdf.ts` (draws with `pdf-lib`), `src/app/api/my-work/invoices/[id]/pdf/route.ts`
- Test: `tests/invoicing/pdf.test.ts`, `tests/invoicing/pdfRoute.test.ts`

**Interfaces:**
- Consumes: `InvoiceDetail` (Task 4), `cleanLine`, `wrapText`, `fitOneLine` (`src/lib/verificationPdf/text`), `formatCents`, `formatRate`.
- Produces: `buildInvoiceLayout(invoice: SentInvoiceDetail): InvoiceLayout` (pages, each an ordered list of text ops `{ text, x, y, size, bold, align }` and rules), `renderInvoicePdf(layout: InvoiceLayout): Promise<Uint8Array>`, route `GET /api/my-work/invoices/[id]/pdf`.

- [ ] **Step 1: Write the failing tests.** Layout (pure): the header carries the number (`INV-0003`), invoice date, due date and the terms label; the From and Bill to blocks use ONLY the frozen copies (a test passes an invoice whose live payer row would differ and asserts the frozen name prints); one table row per line with date (in the job's own zone, so a DST-edge and an overnight job each print the right dates), time range, setting, hours billed to two decimals, the hourly rate, miles and the amount; the total equals the sum of the printed line amounts; no text op contains a private label (the line snapshot has none, and a test feeds a job label into a fake live job and proves it never appears); a line with `personal_job_id` null still prints; 100 lines spill to several pages with the table header repeated and the totals only on the last; characters the font cannot draw (a Cyrillic payer name) become `?`, never a throw; a 300-character address wraps to at most 5 lines. PDF: `renderInvoicePdf` output starts with `%PDF-`, loads with `PDFDocument.load`, and has the page count the layout says. Route: signed out 401, an agency login 403 (a bare body, like the other `/api/my-work` routes), a draft id, an unknown id, another interpreter's id and a malformed id all answer the same bare 404; a sent, paid or void invoice answers 200 with `application/pdf`, `Content-Disposition: attachment; filename="invoice-INV-0003.pdf"` (no payer name), `Cache-Control: private, no-store, max-age=0`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`; a lapsed interpreter still gets 200; a missing table answers 404; one audit row `personal_invoice_downloaded` with `invoiceId=` only.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** US Letter, Times or Helvetica standard fonts, no agency letterhead and no logo, 9 to 10 point table text.
- [ ] **Step 4: Run both files.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoicing): invoice PDF drawn from the frozen rows and its download route`.

### Task 8: Pages and components, read side

**Files:**
- Create: `src/app/(interpreter)/my-work/invoices/page.tsx`, `src/app/(interpreter)/my-work/invoices/[id]/page.tsx`, `src/components/invoices/InvoiceList.tsx`, `src/components/invoices/InvoiceDetail.tsx`, `src/components/invoices/InvoiceStatusPill.tsx`, `src/components/invoices/InvoiceActions.tsx`, `src/hooks/useInvoiceActions.ts`
- Modify: `src/components/myWork/MyWorkTabs.tsx` (an "Invoices" link beside the tabs, to `/my-work/invoices`)
- Test: `tests/invoicing/ui.test.ts`

**Interfaces:**
- Consumes: Tasks 4 and 5, `ProProvider`, `getMyProView`, `lockedOf`, `useProLocked`, `ProNotice` (existing).
- Produces: the list page (status filter All, Draft, Sent, Paid, Void; totals "Outstanding" (sent) and "Paid" in whole cents; each row number or "Draft", payer, date, total, status pill), the detail page (frozen preview of a sent or paid or void invoice, live preview of a draft, Download PDF only for non-drafts), `InvoiceActions` (Mark sent, Mark paid with a date field, Undo paid, Void with a two-step confirm, Delete draft with a two-step confirm), and the "not set up yet" panel.

- [ ] **Step 1: Write the failing tests** (`renderToStaticMarkup`): the list shows each status pill, `Outstanding` is the sum of `sent` totals only and `Paid` the sum of `paid` only, void is in neither; filtering by status shows only that status; the detail of a draft has no Download PDF and has Mark sent and Delete draft; a sent one has Download PDF, Mark paid and Void; a paid one has Undo paid, no Void; a void one has Download PDF and no actions; every money figure is `formatCents`; lapsed (`ProProvider` with `canUsePro: false`): Mark sent, Void and every edit link are absent and a `ProNotice` shows, while Mark paid, Undo paid, Delete draft and Download PDF remain; the not-ready state shows the message; no em-dash anywhere; the My work tabs render an `Invoices` link to `/my-work/invoices`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** (server pages load through Task 4 reads and Task 5 `getInvoicingOverview`, wrapped in `ProProvider`; client pieces call the actions through `useInvoiceActions`, show errors in `role="alert"`, and refresh with `router.refresh()`).
- [ ] **Step 4: Run, then `npx tsc --noEmit` and `npm run lint`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoicing): invoice list and detail pages`.

### Task 9: Pages and components, write side, plus isolation

**Files:**
- Create: `src/app/(interpreter)/my-work/invoices/new/page.tsx`, `src/app/(interpreter)/my-work/invoices/[id]/edit/page.tsx`, `src/app/(interpreter)/my-work/invoices/payers/page.tsx`, `src/components/invoices/DraftBuilder.tsx`, `src/components/invoices/PayerForm.tsx`, `src/components/invoices/PayerList.tsx`, `src/components/invoices/BusinessDetailsForm.tsx`, `src/hooks/useDraftBuilder.ts`
- Test: `tests/invoicing/builder.test.ts`, `tests/invoicing/agencyPaths.test.ts`

**Interfaces:**
- Produces: `DraftBuilder` (payer picker, an "Add a payer" link, eligible jobs as checkboxes with date, hours and the live amount from `lineAmounts`, a running total, a 100-line counter, Save draft), `PayerForm` (every field of the rate card, the exact helper line from Global Constraints, the mileage field in dollars per mile with up to 3 decimals, terms select), `PayerList` (Edit, Archive with a two-step confirm, Delete only when the payer has no invoices), `BusinessDetailsForm`. Pure helper `draftPreview(payer, jobs): { lines: LineAmounts[]; totals; problem: string | null }` used by the builder and tested without React.

- [ ] **Step 1: Write the failing tests:** `draftPreview` matches `lineAmounts` and `totalsOf` for a mixed set, reports `problem` when over 100 lines or over the cap; the builder with no payers says `Add a payer first` and links to the payers page; the builder lists only eligible jobs and shows none already invoiced; unticking updates the total; the payer form shows the helper line exactly and no em-dash, takes dollars per mile (`0.725`), and shows field errors in place; lapsed state (`ProProvider` lapsed): the builder, payer form and business details render read-only with `ProNotice`, and no Save button; `agencyPaths.test.ts` is a source scan: no file under `src/app/(dashboard)`, `src/lib/billing`, `src/components/billing`, `src/app/api/billing` or any agency action imports `@/lib/invoicing`, `@/db/invoicingSchema` or the invoice actions, and no file in `src/lib/invoicing` imports `@/lib/billing` other than `money` (the whole-cent helpers).
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run both files, `npx tsc --noEmit`, `npm run lint`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoicing): draft builder, payers and business details; agency isolation test`.

### Task 10: Security note, demo migration, real-SQL proofs, full suite, browser check

**Files:**
- Modify: `security.md` (a new section "7. Invoicing (personal)")
- Scratch (outside the repo): `scratchpad/scratch33/{seed75.mts, check75.mjs, sql75.mts}`

**Interfaces:** none new.

- [ ] **Step 1: Write the `security.md` section:** invoices are private to the interpreter; no agency reads them; amounts, payers and addresses are never audited or logged; the PDF route is interpreter-only, owner-scoped, `no-store`, identical 404; numbers are assigned atomically and never reused; frozen rows are the only source of a sent PDF; no payer name check beyond email, link, phone and 4-digit runs; payer form forbids consumer names; the document is generated on demand and never stored.
- [ ] **Step 2: Apply to the demo only.** Run `npx tsx scripts/apply-migration.mjs 0022_interpreter_invoicing terpdesk_demo` (report), then with `--yes` once the report is clean. Needs the owner's go-ahead at the start of execution, as for 0021. Never name or query production.
- [ ] **Step 3: Prove the database guarantees on real SQL (`sql75.mts`, demo only, synthetic `e2e75-` rows):** ten concurrent `sendInvoice` calls on one draft produce exactly one `sent` row, one number and a counter of exactly `n+1`; two concurrent drafts holding the same job: exactly one succeeds and the other gets the unique violation; a voided invoice frees its job for a new draft; deleting a job after invoicing (done by SQL, since the app blocks it) leaves the line with `personal_job_id` null and the invoice intact; deleting a payer that has an invoice fails; a sent row with a null frozen copy is rejected by the CHECK; deleting the interpreter cascades everything. Print only counts and pass or fail; clean every `e2e75-` row at the end and print `left` as zeros.
- [ ] **Step 4: Run `npm test`, `npx tsc --noEmit`, `npm run lint`.** Expected: all green (the 1243 existing plus the new tests).
- [ ] **Step 5: Browser check on `terpdesk_demo`** with the production build on :3935 (`prod54.mjs build` then `start`, no Stripe values), synthetic interpreter and signed cookie as in `check74.mjs`, at 1280px and 390px, Pro off: set the business details; add a payer (helper line visible; "Jane Doe jane@example.com" refused); add three personal jobs; build a draft (live total changes as jobs are ticked); Save; Mark sent (number `INV-0001`); the job shows `Invoiced INV-0001` with no Edit or Delete; Download PDF (status 200, `application/pdf`, the bytes parse); Mark paid; Undo paid; Void (jobs free again, number kept); a second invoice gets `INV-0002`; no horizontal overflow; no page errors; one screenshot per state per width. Then restart with fake Pro values (`PRO_ROLLOUT_AT` in the past, fake `STRIPE_*`) and a seeded lapsed subscription (the `seed71.mts` approach, `e2e75-` addresses): the lapsed interpreter can view, download, mark paid and undo, and every create, edit, send and void control is gone with the notice shown. Clean up the demo data and stop the server.
- [ ] **Step 6: Commit** `docs(security): personal invoicing`.

### Task 11: Whole-branch review and hand-off

- [ ] **Step 1:** Run the review package script for `main..HEAD` and review with the Review Focus list above (a fresh reviewer where a subagent is allowed; otherwise a stated self-review).
- [ ] **Step 2:** Fix Critical and Important findings in ONE pass, each with a test that fails first; ledger minors.
- [ ] **Step 3:** Stop. Do not merge or push: report the branch head, the test count, the browser results, the demo-only migration state, and wait for the owner's go-ahead. Production steps (apply 0022 to `postgres`, nothing else) are run only when the owner asks.
