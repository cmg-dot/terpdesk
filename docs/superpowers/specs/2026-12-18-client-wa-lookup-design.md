# Batch 4: WA # lookup and the client do-not-assign list (Josie's item 3)

**Status:** approved by the owner 2026-12-18. Migration `0026_client_interpreter_blocks` (not applied to production yet). `0024` untouched
and still held.

## Approaches (owner's picks)
- Lookup source: **A, the most recent previous job with the same WA #** (no client table, no second copy of names or dates of birth).
  Not chosen: a dedicated client table keyed by WA #.
- Fill behavior: **prompt before overwrite.** Intake fills only EMPTY fields, and only when the earlier jobs agree; staff on the job
  see "Same WA # as a job on Dec 3: Name · DOB [Fill name and DOB]"; earlier jobs that disagree are flagged.
- List storage: **plain normalized WA #** (`provider_one`), fixed-enum reasons, masked (`•••••6789WA`) outside the job page.
  Not chosen: a keyed hash plus the last four.

## WA # lookup (`lib/clientLookup.ts`, `app/actions/clientLookup.ts`)
- `pickClient`: the most recent earlier job with both a name and a date of birth; `disagree` when another earlier job has a different
  name (case and spacing ignored) or date of birth.
- Reads the job's SAVED WA # on the server (the browser never sends one); up to 25 earlier jobs, newest first, via
  `requests_provider_one_idx`.
- Intake (`odhhIntakeProcess.ts`, right after a new job is created): `autofillClientFromWa` fills empty fields only, skips on
  disagreement, never throws.
- Staffing: `ClientLookup` asks whenever the saved WA # changes and shows the prompt unless the job already shows the same client.
  "Fill name and DOB" writes both.
- Logged: audit `client_lookup_filled` with `requestId; fields=N; source=intake|staff`, and an agency-only activity line. Never a
  name, date or WA #.

## Do-not-assign list (`client_interpreter_blocks`)
- Columns: `id`, `agency_id`, `provider_one`, `interpreter_id` (FK, cascade), `reason` (fixed enum or null), `created_by`, `created_at`;
  unique (agency, WA #, interpreter).
- Managed on the job's Staffing panel, next to the WA #: add from the roster with a fixed reason, remove. It needs a saved WA #.
- Listed on the interpreter's profile (agency) with the masked WA # and Remove.
- Warn-only:
  - a "Client conflict" tag in the offer form and Directly assign lists;
  - an amber warning once that person is picked, in the offer form (above Auto-book, which uses the same pick), Directly assign
    and Record past booking.
- Audit `client_block_added` / `client_block_removed`: `blockId; interpreterId` only.
- Reads are best-effort: before 0026 is applied (or on a failed read) the list is empty and nothing breaks.

## HIPAA
- No client name, date of birth or WA # in outbound email, notices, interpreter views or audit values. Tests check that the interpreter
  view, job emails, alerts, notifications and the job-details page never read the list or the lookup, and that the new code passes only
  fixed labels to `logError`.

## Builder's calls
- Intake fills nothing when earlier jobs disagree (the prompt then lets staff decide).
- "Fill name and DOB" replaces both fields (staff clicked it), unlike intake.
- Entries are added from a job (where the client is known), not from the profile.
