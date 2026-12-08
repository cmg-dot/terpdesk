# Personal Job Sign-off (Slice J) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Capture an on-site sign-off (staff name and signature, interpreter signature) on a personal job, lock the hours it confirms, and print it, frozen, on the direct-client invoice.

**Architecture:** Migration `0023` adds `interpreter_job_signoffs` (one per job, never updated) and `interpreter_invoice_line_signoffs` (the copy frozen at "Mark sent"). Plain server modules in `src/lib/signoffs/` hold the rules and SQL; two server actions capture and remove; the personal-job save enforces the hours lock; the invoice layout gains an image op and sign-off pages; an owner-scoped route serves signature images to the browser.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Drizzle (Postgres), `pdf-lib`, node test runner with the fake-database harness (`tests/availability/harness.ts`), `playwright-core` with the installed Chrome.

**Spec:** `docs/superpowers/specs/2026-12-09-job-signoff-design.md`

## Global Constraints

- One migration, `src/db/migrations/manual/0023_personal_job_signoffs.sql`: additive, idempotent, no `DROP TABLE`, no `ALTER TABLE` on an existing table, applied after `0022`. Never applied to `terpdesk_demo` or production in this plan.
- Every sign-off read treats a missing table (`isMissingTable`) as "no sign-offs"; capture and remove answer `NOT_READY` (`src/lib/invoicing/copy.ts`).
- Signatures: data URL `data:image/png;base64,...`, PNG magic, 64 bytes to 300,000 bytes decoded (Phase 14's limits), stored as the base64 text without the prefix.
- Text limits: signer name 2 to 100 characters after trimming; interpreter printed name 0 to 100.
- Audit actions `personal_job_signed` and `personal_job_signoff_removed`, details `jobId=<id>` only. Never a name, image or label in logs or audit rows.
- Pro: capture is refused with `proLockMessage`; remove is open when lapsed.
- No em dashes in interpreter-facing copy. Files at most about 300 lines, no `any`, no new dependency.
- Local servers always get an explicit local `DATABASE_URL` and `DATABASE_SSL=disable` (`.env` points at production).
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Stop before merging.

## Review Focus

1. A job on a draft invoice gets signed afterwards: "Mark sent" must copy that sign-off, and removing it while the draft exists must be refused (Tasks 3, 5).
2. A job is signed, the sign-off removed after its invoice is voided, and the void invoice downloaded again: the void PDF must still show the frozen sign-off (Task 5).
3. An edit that changes only miles or the label on a signed job must save; one that changes the time zone or break must be refused; the comparison must use the sign-off's copied hours, not what the browser sent before (Task 4).
4. A sign-off image URL for another interpreter's job or line, or a malformed id, must get the same bare 404 as a missing one (Task 4).
5. A phone rotated mid-signature must not save misplaced strokes: the pad clears and the Save button disables (Task 6).

---

### Task 1: Migration 0023 and schema

**Files:** Create `src/db/migrations/manual/0023_personal_job_signoffs.sql`, `src/db/signoffSchema.ts`. Test `tests/signoffs/migration.test.ts`.

**Interfaces:**
- Table `interpreter_job_signoffs`: `id uuid pk default gen_random_uuid()`, `interpreter_id uuid not null references interpreters(id) on delete cascade`, `personal_job_id uuid not null unique references interpreter_personal_jobs(id) on delete cascade`, `signer_name varchar(100) not null check (length(btrim(signer_name)) >= 2)`, `signer_png text not null`, `interpreter_name varchar(100) not null default ''`, `interpreter_png text not null`, `signed_at timestamptz not null default now()`, and the confirmed hours `starts_at timestamptz not null`, `ends_at timestamptz not null`, `break_minutes smallint not null`, `time_zone text not null`, `setting varchar(40) not null default ''`. Both png columns `check (length(...) between 88 and 400000)`.
- Table `interpreter_invoice_line_signoffs`: `line_id uuid pk references interpreter_invoice_lines(id) on delete cascade`, and the same signer, interpreter, signed_at and hours columns as above (no job reference).
- A function `refuse_signoff_update()` that raises `'sign-offs cannot be changed'`, attached `BEFORE UPDATE` to both tables, created only when absent (a `DO` block checking `pg_trigger`), so the file can run twice.
- Drizzle: `interpreterJobSignoffs`, `interpreterInvoiceLineSignoffs` in `signoffSchema.ts` (kept out of `schema.ts`, like `invoicingSchema.ts`).

- [ ] **Step 1: Failing test** (pattern of `tests/invoicing/migration.test.ts`): the SQL has no `DROP TABLE`, no `ALTER TABLE`, every `CREATE TABLE`/`CREATE INDEX` uses `IF NOT EXISTS`, the function uses `CREATE OR REPLACE`, each trigger is created inside a `pg_trigger` existence check; it creates exactly the two tables; its header comment says it runs after `0022`; every column the SQL creates appears in `signoffSchema.ts`; the unique constraint on `personal_job_id` is present.
- [ ] **Step 2: Run** `node --import tsx --experimental-test-module-mocks --test tests/signoffs/migration.test.ts`. Expected: FAIL (no file).
- [ ] **Step 3: Write the SQL and the schema.** Header comment in the 0022 style: what each table is for, privacy, apply order, and "applied with 0021 and 0022 at the Interpreter Pro cutover".
- [ ] **Step 4: Run** it. Expected: PASS. Also prove the SQL on real Postgres: create a throwaway local database from `terpdesk_shots` (loopback host only), apply `0022` then `0023` twice, and confirm an `UPDATE` on each table raises. Drop the database.
- [ ] **Step 5: Commit** `feat(signoffs): migration 0023 and schema`.

### Task 2: Rules, validation and the shared PNG check

**Files:** Create `src/lib/signatureImage.ts`, `src/lib/signoffs/rules.ts`, `src/lib/validation/signoff.ts`. Modify `src/lib/onsiteSignoff.ts` (use the shared decoder; behaviour unchanged). Test `tests/signoffs/rules.test.ts`.

**Interfaces:**
- `decodeSignaturePng(dataUrl: unknown): Buffer | null` (prefix, magic, 64 to 300,000 bytes); `pngSize(bytes: Uint8Array): { width: number; height: number } | null` (from the IHDR chunk); `fitWithin(size, box: { width: number; height: number }): { width: number; height: number }` (keeps the aspect ratio, never upscales past the box).
- `parseSignoff(input: unknown): { ok: true; data: { jobId: string; signerName: string; staffConfirmed: true; signerPng: Buffer; interpreterName: string; interpreterPng: Buffer } } | { ok: false; error: string; fieldErrors: Record<string, string> }`. Messages: `Enter the signer's printed name.`, `Tick the box to confirm the signer is staff of the organization.`, `Ask the signer to sign in the box.`, `Sign in the box yourself.`.
- `canSign(job: { startsAt: string }, nowMs: number): boolean` (on or after the start).
- `HOURS_FIELDS = ["startsAt", "endsAt", "breakMinutes", "timeZone", "setting"] as const`; `changedHours(signed: SignedHours, next: SignedHours): boolean`, where `SignedHours = { startsAt: string; endsAt: string; breakMinutes: number; timeZone: string; setting: string }` compared as instants and values.
- Copy constants in `src/lib/signoffs/copy.ts`: `STAFF_LABEL = "I am authorized staff of the organization this service was for. I am not the person who received interpreting."`, `HOURS_LOCKED = "These hours are signed off. Remove the sign-off to change the date, times, time zone, break or setting."`, `REMOVE_LOCKED_DRAFT`, `REMOVE_LOCKED_INVOICE`, `ALREADY_SIGNED`, `NOT_STARTED = "You can get a sign-off once the job has started."`.

- [ ] **Step 1: Failing tests:** decoder accepts a real PNG and refuses a JPEG data URL, a non-PNG, under 64 bytes, over 300,000 bytes, non-strings; `pngSize` reads 640x180 from a generated PNG; `fitWithin` on 640x180 into 230x70 gives 230x64.69 (and a tall image is height-bound); `parseSignoff` refuses each missing part with its message and trims names; `canSign` at start minus 1 ms is false, at start true; `changedHours` false for a different label or miles only, true for each hours field, and treats the same instant in a different string form as unchanged. No test covers Phase 14's `onsiteSignoff.ts` yet, so first add one to this file that pins its behaviour (a valid PNG is accepted; an invalid one throws "The on-site contact's signature is not a valid image.") and see it pass before the refactor.
- [ ] **Step 2: Run** `tests/signoffs/rules.test.ts`. Expected: the new rules FAIL, the Phase 14 guard passes.
- [ ] **Step 3: Implement.** Move Phase 14's decode logic into `signatureImage.ts` and have `onsiteSignoff.ts` call it (same error text there).
- [ ] **Step 4: Run** both. Expected: PASS.
- [ ] **Step 5: Commit** `feat(signoffs): rules, validation and a shared signature check`.

### Task 3: Store and writes

**Files:** Create `src/lib/signoffs/store.ts`. Test `tests/signoffs/store.test.ts`.

**Interfaces (plain server code, interpreter id from the caller's session in every statement):**
- `type SignoffMeta = { id: string; jobId: string; signerName: string; interpreterName: string; signedAt: string; hours: SignedHours }`.
- `readJobSignoffs(interpreterId: string): Promise<Record<string, SignoffMeta>>` (keyed by job id; `{}` on a missing table or read error, logged by code).
- `readJobSignoff(interpreterId, jobId): Promise<SignoffMeta | null>`.
- `insertSignoff(exec, interpreterId, job: PersonalJobView, data): Promise<{ ok: true; id: string } | { ok: false; reason: "already_signed" }>` (copies the job's hours; a 23505 becomes `already_signed`).
- `removeSignoff(exec, interpreterId, jobId): Promise<{ ok: true } | { ok: false; reason: "not_found" | "on_draft" | "on_invoice" }>`: refused when the job is on a counting invoice line (reuse `jobInvoiceLock`).
- `signoffImage(interpreterId, kind: "job" | "line", id: string, who: "signer" | "interpreter"): Promise<Buffer | null>` (a line is found through its invoice's `interpreter_id`).

- [ ] **Step 1: Failing tests (harness):** reads scope by `interpreter_id` (rendered SQL params include it); a missing table gives `{}`/null; insert copies the job's start, end, break, zone and setting and never the label; a unique violation becomes `already_signed`; remove is refused for a job on a draft (`on_draft`) and on a sent or paid invoice (`on_invoice`) and deletes nothing; `signoffImage` for a line joins through the invoice and filters by interpreter.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `feat(signoffs): store`.

### Task 4: Actions, the hours lock and the image route

**Files:** Create `src/app/actions/jobSignoff.ts`, `src/app/api/my-work/signoffs/[kind]/[id]/[who]/route.ts`. Modify `src/app/actions/personalJobs.ts`. Test `tests/signoffs/actions.test.ts`.

**Interfaces:**
- `captureJobSignoff(input: unknown): Promise<{ success: true; signoff: SignoffMeta } | { success: false; error: string; fieldErrors?: Record<string, string> }>`: interpreter session (`requireInterpreter`), Pro check, `parseSignoff`, own job, `canSign`, insert, audit, `revalidatePath("/my-work")`.
- `removeJobSignoff(jobId: string): Promise<{ success: true } | { success: false; error: string }>`: no Pro check.
- `savePersonalJob`: after the invoice lock, when the job has a sign-off and `changedHours(signoff.hours, next)`, refuse with `HOURS_LOCKED`.
- Route `GET`: interpreter session only, `kind` in `job|line`, `who` in `signer|interpreter`, uuid id; `image/png`, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`; otherwise one bare 404 (401 signed out).

- [ ] **Step 1: Failing tests:** agency or no session refused before any read; lapsed Pro refused for capture but allowed for remove; another interpreter's job id is "not found"; a job that has not started gives `NOT_STARTED`; a second capture gives `ALREADY_SIGNED`; audit details are `jobId=<id>` with no name; a signed job's save changing only miles or label succeeds, changing break or time zone gives `HOURS_LOCKED`; the route answers a foreign id, a bad `kind`, a bad `who` and a malformed id with the same bare 404, and a good one with the PNG bytes and headers.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it and `tests/invoicing/*.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(signoffs): capture and remove, the hours lock and the image route`.

### Task 5: Frozen at send, on the PDF and in the preview

**Files:** Modify `src/lib/invoicing/writes.ts` (`sendInvoice`), `src/lib/invoicing/types.ts`, `src/lib/invoicing/store.ts` (`readInvoice`), `src/lib/invoicing/layout.ts`, `src/lib/invoicing/pdf.ts`, `src/app/api/my-work/invoices/[id]/pdf/route.ts`, `src/components/invoices/InvoicePreview.tsx`. Create `src/lib/invoicing/signoffPages.ts` (keeps layout.ts under 300 lines). Test `tests/signoffs/invoice.test.ts`.

**Interfaces:**
- `LineView.signoff: SignoffMeta | null` (a draft reads the job's current sign-off, a sent, paid or void invoice reads its frozen copy, keyed by line id; `kind` for the image route is `job` for a draft and `line` otherwise).
- `sendInvoice`: after the lines are repriced, insert one `interpreter_invoice_line_signoffs` row per line whose job has a sign-off, copying every column. In the same transaction, so a failure takes no number.
- `Op` gains `{ kind: "image"; key: string; x: number; top: number; width: number; height: number }`; `InvoiceLayout` gains `images: Record<string, Uint8Array>`; `buildInvoiceLayout(invoice, fonts, signoffImages?: Record<string, { signer: Uint8Array; interpreter: Uint8Array }>)`.
- `layoutSignoffPages(lines: LineView[], images, fonts): Op[][]`: heading "Service sign-offs", up to three blocks a page. Block: "Line N", the confirmed date and times in the line's zone with break and setting, then two columns: "Signed for the organization by" with the name and the signer image fitted to 230 by 70, and "Interpreter" with the name (or "Interpreter") and image; then "Signed <date>, <time> <zone>". These pages come after the totals and payment instructions and are counted in "Page N of M".
- `renderInvoicePdf` embeds each image once with `embedPng` and draws image ops.
- The PDF route reads the frozen images for the invoice's lines; an image that cannot be read answers 502 (never a PDF missing a sign-off).

- [ ] **Step 1: Failing tests:** send copies a signed job's sign-off into the line table and none for unsigned jobs, inside the send (a failure before the number leaves no copy); a sent invoice's lines carry the frozen sign-off even when the job's sign-off rows are gone; the layout puts sign-off pages after the totals with three blocks per page for seven signed lines (three pages), each image op fitted within 230 by 70, page numbers counting them, and none of the private label; the PDF parses with `pdf-lib`, has the right page count and contains both printed names; a void invoice still has its sign-off pages; `InvoicePreview` renders "Service sign-offs" with image URLs for `job` on a draft and `line` once sent.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** it and `tests/invoicing/*.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(signoffs): frozen at send, printed on the invoice and shown in the preview`.

### Task 6: The capture screen and the job row

**Files:** Create `src/components/myWork/SignoffSheet.tsx` (and a small step component if it passes 300 lines). Modify `src/components/ui/SignaturePad.tsx`, `src/components/myWork/PersonalJobRow.tsx`, `src/components/myWork/PersonalJobsBoard.tsx` (pass the sign-off map), the My work page loader. Test `tests/signoffs/ui.test.ts`.

**Interfaces:** `SignoffSheet({ job, onClose, onSigned }: { job: PersonalJobView; onClose: () => void; onSigned: (s: SignoffMeta) => void })`. `PersonalJobRow` gains `signoff: SignoffMeta | null`.

- [ ] **Step 1: Failing tests (static render and source checks):** the sheet shows the date, times, hours and setting and never the label; step 1 has the printed-name field, the staff box with `STAFF_LABEL` and a pad named "Signer's signature"; Save is disabled until both pads and the box are done (a pure `readyToSave` helper, tested directly); a failed save keeps the drawings (the error path does not reset state: source check); the row shows "Get sign-off" for a started, unsigned job, nothing for an upcoming one, "Signed by <name>, <date>" plus "Remove sign-off" for a signed one, and the delete confirmation says "and its sign-off"; `SignaturePad` observes its size and, on a change, clears and calls `onChange(null)` with the notice "The screen changed size, so the signature was cleared. Please sign again."
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement.** Sheet: `fixed inset-0` on small screens, a centred dialog from `sm`; the pad 220 px tall on phones; focus moves to each step's heading; Escape closes only when nothing is drawn yet.
- [ ] **Step 4: Run** it, then `npm test`, `npm run lint`, `npx tsc --noEmit`. Expected: all green; name any red test.
- [ ] **Step 5: Commit** `feat(signoffs): capture screen and the signed job row`.

### Task 7: Verify on a throwaway database, and docs

**Files:** Modify `security.md` (a "Personal job sign-offs" paragraph: who signs, storage, immutability, image route, agency isolation) and `tests/invoicing/agencyPaths.test.ts` (or its equivalent) to include `src/lib/signoffs` and `signoffSchema`.

- [ ] **Step 1:** Add the agency-isolation scan entries; run it. Expected: PASS.
- [ ] **Step 2:** `npm run build`. Expected: success.
- [ ] **Step 3: Headless Chrome** on `terpdesk_signoff_verify` (copy of `terpdesk_shots`, then `0022` and `0023` applied; dev server with explicit local `DATABASE_URL`, `DATABASE_SSL=disable`, dead `AWS_ENDPOINT_URL`). Each an explicit pass or fail:
  - Desktop 1440: sign a started job with the mouse (pointer strokes on both pads), staff box ticked; the row shows "Signed by"; editing the break is refused with `HOURS_LOCKED`, editing miles saves.
  - Phone 390 with touch: a stroke drawn with CDP `Input.dispatchTouchEvent` on both pads saves; rotating the viewport mid-signature clears the pad and disables Save.
  - Invoice: draft with the signed job shows the sign-off block (images load from the route); "Remove sign-off" is refused while drafted; Mark sent; the PDF has a "Service sign-offs" page with both names; void it, remove the sign-off, download again: the void PDF still has it.
  - Another interpreter's image URL is 404; an upcoming job has no "Get sign-off"; no page errors.
- [ ] **Step 4:** Drop the database; commit `docs(security): personal job sign-offs`.

### Final review and fix pass

- [ ] Whole-branch review on the most capable model (package from the merge base, this plan and its Review Focus, the ledger rulings). Fix Critical and Important findings in one pass, each with a failing test first, then the whole suite. Ledger the minors. Stop and report; do not merge.
