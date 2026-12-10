# Job picker and quarterly summary polish: design

**Date:** 2026-12-11. **Size:** a small change (two screens, no data changes), so this is the short design with no builder check.

## Why

The live smoke test on myterpdesk.com raised two problems:

- **The New invoice job list** (`/my-work/invoices/new`, and the same picker on "Edit draft") is one flat list of every job that can still be invoiced. The page loads up to 2,000 personal jobs, and the "100" in "0 of 100 jobs" is the most lines one invoice can hold, not a cap on the list. With dozens of jobs it gets crowded, and the job's own label (the name the interpreter gave it) is never shown.
- **The quarterly summary** (`/my-work/summary`) doesn't say why an interpreter would look at it. The set-aside field's placeholder "25" reads as a value already filled in. A sent invoice that isn't marked paid counts as $0.00, with nothing explaining why.

## Goals

- The picker stays quick to scan with 50+ jobs, at 1280 px and 390 px.
- A ticked job is never lost from view without the screen saying so.
- At a glance, the summary says what it is and who it's for. The set-aside is opt-in and never looks pre-filled.

## Non-goals

- Database, schema, loader-query or migration changes. Jobs stay unlinked to payers.
- A date-range filter, "tick all", sort choices or a setting filter in the picker.
- Agency pay in the summary. Income stays **paid personal invoices only**, because agency pay never goes through terpDESK.

## Anti-goals

- **Tax advice.** No rates, due dates or "you owe" wording.
- **Silent hiding.** A filter must never take a ticked job off the invoice or hide it without saying so.

## Approaches considered

**Picker:**
- **A, picked by the owner:** search, a signed-off filter, month headings and Show more.
- **B:** choose a date range first, then "tick all in range". Dropped: a new date control and a tick-all rule bounded by the 100-line limit, for a billing habit we haven't confirmed.
- **C:** month sections that expand and collapse, with no search. Dropped: poor for finding one job.

**Summary:**
- **A + B, picked by the owner:** new copy and empty states, with the set-aside hidden until asked for.
- **C:** a banner for the current quarter. Dropped as a bigger change than the problem needs.

## What gets built

### Job picker (decided by the owner)

- **Each row:**
  - The label is the first line when it has one, then the date and time.
  - With no label, the date and time are the first line, as today.
  - The setting, hours, miles and "Signed off" badge stay on the line below.
- **Search box:** placeholder "Search label or setting". "/" jumps to it and Escape clears it. It matches label or setting, every typed word, ignoring case (the existing `matchesJobQuery`).
- **Filter pills:** All, Signed off, Not signed off, each with its count.
- **Month headings** ("November 2026"), newest first.
- **Paging:** 20 jobs, then "Show 20 more (28 left)".
- **Ticked jobs hidden by a filter stay ticked and stay on the invoice.** The counter says so: "3 of 100 jobs, 1 hidden by your search".

### Job picker: my calls

- **Counter wording:** I kept the existing "3 of 100 jobs" and add ", 1 hidden by your search" (or "by your filter", or "by your search and filter") only while something is hidden. That stays close to the owner's wording and keeps today's tests.
- **Pill counts:** they count jobs that match the current search, so each pill shows where the matches are.
- **Month headings** use the job's own time zone, the same one its date line uses.
- **Show more never hides a ticked job.** The list always runs at least as far as the last ticked job that passes the search and filter. This matters when editing a draft whose jobs are older than the newest 20.
- **Show more resets** to the first 20 when the search or filter changes (as on the website requests board).
- **"Clear filters"** appears beside the counter while a search or filter is active. With no matches, the list shows "No jobs match your search or filter." and the same button.
- **The search box is moved out of the My work toolbar** into a shared `SearchField`, so both screens use one copy. My work looks and works exactly as before.
- **When Pro has lapsed,** search, filter and Show more still work, and the checkboxes stay disabled as today.

### Quarterly summary (decided by the owner)

- **Intro, exactly:** "Your freelance money by quarter: what you were paid on your invoices, what you spent, and miles driven. Handy when you set money aside for taxes or meet your accountant."
- **Set-aside:** hidden behind a quiet "+ Estimate a set-aside" button. When opened, the field is blank with no placeholder.
- **Unpaid hint:** when any invoice is sent but not marked paid, "2 invoices sent but not marked paid." with a link to Invoices.

### Quarterly summary: my calls

- **A remembered percentage opens the set-aside.** If this browser saved one, the field opens with it, a moment after the page draws, because browser storage is read only after loading.
- **A "Remove" button** clears the percentage, forgets it and closes the field.
- **Focus:** opening by clicking puts the cursor in the field. Opening because of a saved value doesn't.
- **Hint wording:** "1 invoice sent but not marked paid." / "N invoices sent but not marked paid.", then "Income counts an invoice once it is marked paid." and the link "Go to invoices" (`/my-work/invoices`).
- **What the hint counts:** every invoice whose status is `sent`, whatever its date, because it describes now, not the chosen year. It shows on every year. It hides when there are none, or when invoices couldn't be read (that card already says why).
- **Placement:** the hint sits under the Year and set-aside controls, above the quarter cards, in the quiet tint used by "This quarter" (not a warning colour).
- **The existing set-aside note** ("Your own percentage, saved in this browser. Your own estimate. Not tax advice.") stays as it is.

## Constraints

- No em dashes on invoice or summary screens (tests already forbid them).
- TypeScript strict, no `any`, files under about 250 lines.
- Reuse existing parts: `matchesJobQuery`, `useSlashToFocus`, the My work pill styles, and the "Show N more (X left)" pattern.
- Browser checks run only on a throwaway copy of the local `terpdesk_shots` database, under `next dev` with the local-only settings. Production and `terpdesk_demo` stay untouched.

## Left to the builder

- Exact spacing and the heading style for months.
- Whether the pills animate like the My work tabs.
