# Invoicing Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an interpreter choose their first invoice number, and make two invoicing messages tell the truth (a job locked by a paid invoice; a job that rounds to $0.00).

**Architecture:** No migration: the counter `interpreter_invoice_settings.next_number` already exists. The Business details save accepts an optional starting number, refused once any invoice has a number. The two messages are changes to existing pure rules and copy.

**Tech Stack:** Next.js 14 server actions, Drizzle, node test runner with the fake-database harness; headless Chrome on a throwaway local database.

**Spec:** `docs/superpowers/specs/2026-12-06-personal-invoicing-design.md`, plus the owner's three points of 2026-12-09 (this plan's goal).

## Global Constraints

- No migration, no new dependency, no `any`, files at most about 300 lines. No em dashes in interpreter-facing copy.
- The `INV-` prefix and four-digit padding stay. Expenses and the deferred list stay out.
- `terpdesk_demo` and production are never connected to. `.env` points at production, so any local server passes an explicit local `DATABASE_URL`.
- Landing page copy is not changed.
- Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Stop before merging.

## Review Focus

1. A stale tab that was opened before the first send must still be able to save business details: the form sends a starting number only when the person changed it.
2. A save with a starting number after a send must change nothing at all (not even the address typed with it).
3. A send racing a starting-number save must not reuse or overwrite a number: the settings row is locked by the upsert before the check.
4. A draft saved under a good rate, then the payer's rate lowered: sending must explain the $0.00, not fail generically.
5. A lapsed interpreter cannot change the number (the existing Pro gate on the save).

---

### Task 1: Starting invoice number

**Files:** Modify `src/lib/validation/invoicing.ts`, `src/lib/invoicing/writes.ts`, `src/lib/invoicing/copy.ts`, `src/app/actions/invoiceSettings.ts`, `src/lib/invoicing/load.ts`, `src/components/invoices/PayersPageClient.tsx`, `src/components/invoices/BusinessDetailsForm.tsx`, the payers page. Test `tests/invoicing/startingNumber.test.ts`.

**Interfaces:**
- `SettingsValues.startingNumber?: string`; `parseSettings(input): ParseResult<SettingsData>` where `SettingsData` has the four texts and `startingNumber: number | null` (blank or absent = null; else a whole number 1 to 999999, error `Enter a whole number from 1 to 999999.`).
- `saveSettings(exec, interpreterId, data: SettingsData): Promise<{ ok: true } | { ok: false; reason: "numbering_started" }>`: upsert the details (locks the row), then, if a number was given, refuse when any invoice has a number, else set `next_number`. The action runs it in a transaction and rolls back on refusal.
- `PayersData` gains `numberingStarted: boolean`; `BusinessDetailsForm` gains `nextNumber: number` and `numberingStarted: boolean`.

- [ ] Failing tests: parser; a first save with `startingNumber "47"` sets `nextNumber 47`; without it the counter is not touched; with a numbered invoice present the action refuses with a `startingNumber` field error and nothing is kept; the form shows the field before the first send and a read-only "Next invoice number" after; it is sent only when changed (source check).
- [ ] Implement; run `tests/invoicing/*.test.ts`; commit.

### Task 2: The two messages

**Files:** Modify `src/lib/invoicing/lock.ts`, `src/lib/invoicing/preview.ts`, `src/lib/invoicing/writes.ts`, `src/lib/invoicing/copy.ts`. Test `tests/invoicing/messages.test.ts`, update `tests/invoicing/lock.test.ts`.

**Interfaces:** `JobInvoiceLock.paid: boolean`; `ZERO_LINE: string`; `"zero_line"` added to the save and send outcomes and their problem maps.

- [ ] Failing tests: a paid lock reads `This job is on paid invoice INV-0012. Set the invoice back to Sent (Undo paid), then void it, to change this job.`; a $0.20 rate on a one-minute job is refused by the preview, by `saveDraft` and by `sendInvoice` with `ZERO_LINE`, writing nothing and taking no number.
- [ ] Implement; run; commit.

### Task 3: Verify

- [ ] `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build`.
- [ ] Headless Chrome on `terpdesk_invoice_verify` (a copy of `terpdesk_shots` with `0022` applied): set the starting number to 47, send an invoice, it is `INV-0047` and the field is gone; the paid-lock message on the job; the $0.00 message in the builder and on send; 390 px. Drop the database.
