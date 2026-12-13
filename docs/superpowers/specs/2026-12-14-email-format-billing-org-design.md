# Email Format and billing organization (Josie's feedback, 2026-12-14)

## Why
Josie: a virtual assignment's email said `Format: In person` (interpreters who do both get confused), and `Program: WA ODHH` should name
the billing organization (DVR, WASILC, SCC, WSH).

## What is wrong today
- `summarizeJob` (lib/jobSummary.ts), which feeds every interpreter email, prints the saved format text, else "In person". The app's job
  screen (`interpreterJobView`) treats a meeting link as online (Virtual, or Hybrid with a physical place) and, with no saved format, a
  "Virtual" or empty venue as Virtual. The email ignores both.
- The staff edit page starts from `mapRequestRow`'s format, which ignores the link, so a save writes "In person" back onto an online job;
  `updateRequest` also falls back to "In person".
- `Program` is a fixed funding label and never reads the form's "Billing Organization Name" (`data.requester.billOrg`).

## Decisions (owner, 2026-12-14)
- One format rule in one pure helper (lib/jobFormat.ts), used by `summarizeJob`, `interpreterJobView` and `mapRequestRow`. Emails show one
  of three fixed labels, with no em dash: "In person", "Virtual", "Hybrid (in person and virtual)". The app keeps its current wording.
- The edit page and `updateRequest` never write "In person" for a job whose format was never set: they start from the shared rule.
- Billing organization, **Option A**: the Program row names it in the **offer** and **booking confirmation** emails only, and only on
  **state jobs**. Every other email keeps the fixed program label. Value: `requester.billOrg`, trimmed to its code ("- DVR - DVR Access for
  Employees" reads "DVR"), passing `sanitizeOrganization` (SCC and WSH join its known acronyms); else the fixed label ("WA ODHH").
- The offer email hides its Organization row when it names the same organization as Program.
- security.md's email exception is updated to say exactly this.

## Review fix pass (fresh Opus review)
- Program takes only an exact known code; "Renee Takeuchi - DVR" or a clinic's name falls back to the fixed label. SCC and WSH are
  billing codes only and do not widen the offer's Organization filter.
- The edit form keeps a format staff saved (a no-change save no longer turns "In person" plus a link into Hybrid, which changed travel
  eligibility and the location text); the rule fills in only when nothing was saved.
- No format and no venue, but an address, building or room, reads In person (so auto-book stays virtual-only).
- Deferred minors: an em dash or lower-case code ("— DVR —", "- dvr -") falls back to WA ODHH rather than reading DVR; a format code
  named like an object property ("constructor") would throw; the offer's existing Organization row still accepts "Name - DVR"
  (pre-existing); travel eligibility treats "In person plus a link" as online while the app and emails say Hybrid (pre-existing).

## Approaches considered
- A (chosen): billing organization in offer and confirmation only. Answers Josie; fewer emails carry codes such as WSH (a psychiatric
  hospital).
- B: every interpreter email. Widest exposure; rejected.
- C: fix the offer's Organization row only. Confirmations would still say WA ODHH; rejected.

## Not changed
`JobSummary.program` (billing categories read it), the calendar feed (no organization, by its own rule), the offer link and job-details
pages (not emails; a possible follow-up), the quick-edit modal.

## Tests (node:test, written first)
tests/jobs/emailFormatProgram.test.ts: the format rule's cases, the email labels, the billing organization cases (codes, trimming, unsafe
values, non-state jobs, fallback), Program per email (offer and confirmation yes; reminder and notices no), the Organization de-duplication,
and the privacy assertions (no place, client or SRN).
