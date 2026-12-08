# On-site sign-off for personal jobs (Slice J): design

Date: 2026-12-09. Branch `feat/job-signoff` (off `main` at `d3abc3b`). Decisions confirmed by the owner the same day. Builds on Slice I (`2026-12-06-personal-invoicing-design.md`) and reuses Phase 14's agency sign-off parts (`a0c4e20`).

## Intent

A standalone interpreter on a direct freelance gig can have the organization's staff confirm the hours on the interpreter's own phone or laptop, and that confirmation prints on the invoice the interpreter later sends the organization.

## Goals, non-goals, anti-goals

- Goals: capture a sign-off on a personal job (signer's printed name and drawn signature, the interpreter's drawn signature and optional printed name, a server timestamp); keep it unchangeable; lock the hours it confirms; print it on any invoice that contains the job, frozen at "Mark sent".
- Non-goals: offline capture, a typed-name alternative to drawing, saved or reused interpreter signatures, sign-offs on agency jobs (Phase 14 covers those), emailing.
- Anti-goals: the name or signature of the person who received interpreting reaching a payer; the private job label, payer or rate shown to the signer; any agency page, query or email reading a sign-off; a sent invoice whose sign-off pages can change.

## Constraints

- Migration `0023_personal_job_signoffs.sql`, additive and idempotent, two new tables and an update-refusing trigger on each; applied with `0021` and `0022` at the Interpreter Pro cutover (demo first, production only when asked). Without it, every sign-off read fails open (no sign-offs) and capture says "not set up yet".
- Signatures are PNGs checked by Phase 14's rules (real PNG, at most 300 KB), stored in Postgres as base64 text.
- Pro: capturing needs Pro; viewing, removing and PDFs stay open when lapsed. Audit rows carry ids only.
- No em dashes in interpreter-facing copy; files at most about 300 lines; no `any`.

## Decisions

1. **Who signs.** The signer must tick "I am authorized staff of the organization this service was for. I am not the person who received interpreting." before the signature can be saved; the server refuses without it. (A personal job has no organization name, so the box cannot name one: the builder's call, for the owner to confirm.)
2. **Which invoices.** Every invoice that contains a signed job prints its sign-off. No per-draft choice.
3. **Where.** "Service sign-offs" pages after the totals and payment instructions, about three blocks per page, signatures scaled to fit; the draft preview shows the same blocks.
4. **Hours lock.** Once signed, the job's date, start and end, time zone, break and setting cannot change until the interpreter chooses "Remove sign-off". Miles and the private label stay editable. Time zone is locked with the times because it changes them.

## Rules

- One sign-off per job (unique). It can be captured from the job's start time onwards, on the interpreter's own job only. It copies the confirmed hours (start, end, break, time zone, setting) when signed.
- Rows are never updated (trigger). "Remove sign-off" deletes it, and is refused while the job is on a draft, sent or paid invoice. Deleting the job deletes its sign-off; the delete confirmation says so.
- "Mark sent" copies each line's sign-off into `interpreter_invoice_line_signoffs`; a sent, paid or void invoice draws only that copy. A draft shows the job's current sign-off.
- Signature images reach the browser only through an owner-scoped image route (`private, no-store`, bare 404 otherwise); the PDF route reads the bytes on the server.

## Capture screen

Full-screen sheet on a phone, dialog on a desktop. The signer sees the date, start and end time, hours and setting only. Step 1, signer: printed name, the staff box, the pad. Step 2, interpreter: the pad and an optional printed name, then Save. Save is enabled only when both pads have strokes and the box is ticked. A failed save keeps both drawings. The shared `SignaturePad` re-measures when the screen size changes (a rotated phone): it clears and says so, since old strokes would be misplaced.
