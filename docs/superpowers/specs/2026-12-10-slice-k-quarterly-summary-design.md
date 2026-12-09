# Slice K: Quarterly income, expense and mileage summary

Date: 2026-12-10. Branch `feat/slice-k-quarterly-summary` off `main` (`d5800ba`). Requested by the owner; scope and calls confirmed the same day.

## Intent

A standalone interpreter sets money aside for taxes every quarter. Today terpDESK knows what they were paid on their own invoices, what they
spent and how far they drove, but only shows a whole-year expense and mileage card on the Expenses tab. Slice K puts the year side by side by
calendar quarter, with an optional set-aside percentage they choose themselves, so "how much should I move to savings this quarter" is one
glance, without terpDESK ever deciding what is taxable or deductible.

Success: an interpreter opens Summary, picks a year, and sees for each quarter what they collected, what they logged as expenses and how many
miles were counted, and, if they typed a percentage, "25% of $4,200.00 collected = $1,050.00", with the note that it is their own estimate.

## Goals

1. Per calendar quarter (Q1 Jan–Mar, Q2 Apr–Jun, Q3 Jul–Sep, Q4 Oct–Dec) of a chosen year, plus the year's total:
   - **Collected from your invoices**: the total of the interpreter's own invoices with status `paid`, in the quarter of their `paid_on`.
   - **Expenses logged**: the total and count of their expenses, in the quarter of `spent_on`.
   - **Counted miles**: exactly the Expenses tab's definition (approved agency miles and completed personal jobs' counted miles, by the job's
     local start date; reported-but-unapproved agency miles are not counted), shown per source and combined.
2. An optional set-aside percentage the interpreter types, remembered in this browser, applied to collected income only:
   "25% of $4,200.00 collected = $1,050.00", per quarter and for the year, beside "Your own estimate. Not tax advice."
3. A year selector: the years the Expenses card offers (expenses and agency or personal miles, approved or reported), plus the years of a
   paid invoice's `paid_on`, plus the current year, so the two screens offer the same years.
4. It works on production before the invoice tables exist: income says "Invoices not set up yet" and expenses and miles still show.

## Non-goals

- No database, schema or migration change. No new server action.
- No tax brackets, no automatic tax figure, no mileage rate, no judgment of what is deductible or reimbursed.
- No change to the Expenses tab or its yearly card, to invoices, or to how miles are computed.
- Agency pay is not income here: it never passes through terpDESK. The label says "from your invoices".
- No CSV or PDF export of the summary.

## Anti-goals

- A summary that disagrees with the Expenses card or the invoice list for the same period.
- A missing or failing source shown as $0.00 or 0.0 mi (it must say it is unavailable, as the Expenses card does).
- A set-aside that looks like advice or a computed tax.
- A set-aside total that does not add up from the quarters by a cent.

## Constraints

- Next.js 14 App Router, TypeScript strict, Tailwind tokens only (house palette `--forest` #0B3B32, `--canvas` #F9F8F4); no hex in
  components; no Tailwind class strings in `src/lib` or `src/hooks`; files under about 250 lines.
- Agency isolation: nothing under the agency folders imports the summary (a new scan test for `@/lib/summary` and
  `@/components/myWork/summary`, since the invoicing scan only matches invoicing paths); no new server action imports invoicing (the
  invoicing scan allows only invoice actions and the personal-job lock).
- House copy: no em dashes in these screens (the invoicing UI tests forbid them), so the note reads "Your own estimate. Not tax advice."
- Touch targets `min-h-11` on a phone; the page works at 390 with no sideways scroll.

## Approaches (decided)

1. **Where it lives: a dedicated page `/my-work/summary` (picked).** A "‹ My work" back link above the heading, and a "Summary" link beside
   "Invoices" in My work's row (a link, outside the tab list, styled to match). The server page loads invoices, expenses and miles together;
   the year lives in the address (`?year=2026`), so reloading or sharing keeps it. Rejected: a fourth client tab inside My work, which would
   fetch lazily through a loader action like the Expenses tab does, and could not keep the year in the address.
2. **Set-aside base: collected income (owner's choice A).** Rejected: income minus logged expenses (treats every expense as deductible) and a
   toggle between the two.
3. **Set-aside storage: `localStorage` (owner's choice).** Per browser, so a phone and a laptop each remember their own. Rejected: a database
   column (needs a migration).

## Decisions

### Rules (pure, `src/lib/summary/`)

- `quarterOf("yyyy-MM-dd")` is 1 to 4 from the month; dates are already calendar days (`paid_on`, `spent_on`, a job's local start date), so
  no time-zone shifting happens here. `QUARTER_LABELS`: Q1 "Jan–Mar", Q2 "Apr–Jun", Q3 "Jul–Sep", Q4 "Oct–Dec" (en dashes).
- `summarizeQuarters({ year, today, invoices, expenses, miles })` returns four quarters and the year total. Each quarter has its state
  (`past`, `current` or `future` against `today`), collected income and the count of paid invoices, expense total and count, and agency,
  personal and combined miles. A source that could not be read is `null` everywhere (never 0); combined miles are null unless both are read.
  Miles are summed in tenths with the same rounding as the Expenses card (its `sumMiles` in `src/lib/expenses.ts`, today a private const,
  gains an `export`; nothing else in that file changes).
- A future quarter (after `today`) that already has records (an expense may be dated tomorrow) shows its figures like any other; "Not
  started" appears only for a future quarter with nothing recorded. So the four quarters always add up to the year.
- Only `status = 'paid'` counts as collected, by `paid_on`; an invoice marked paid then undone is `sent` again and drops out.
- `summaryYears(...)`: `taxYears(...)` (the Expenses card's years) plus the years of `paid_on`, newest first.
- `parseSetAside(text)`: empty means off; otherwise a number from 0 to 100 with at most two decimals, an optional trailing `%`, as
  basis points (25 → 2500, 22.5 → 2250). Anything else is an error: "Enter a percentage from 0 to 100."
- `setAsideCents(incomeCents, basisPoints) = Math.round(incomeCents * basisPoints / 10000)`, whole cents. The year's set-aside is the sum of
  the four quarters' set-asides, so the column always adds up. Text: `25% of $4,200.00 collected = $1,050.00` (the percent as typed, trimmed
  of trailing zeros: 22.50 shows as 22.5%).

### Loading (`src/lib/summary/load.ts`, plain server code called by the page)

- `loadQuarterlySummary(requestedYear?)`: the signed-in interpreter only (`requireInterpreter`; not linked shows the existing notice).
- Three sources read in parallel, each failing on its own:
  - invoices: `listInvoices` → `ok`, or `not_ready` when the 0022 table is missing, or `error` (logged);
  - expenses: `readExpenses` → `ok`, `not_ready` (0018 missing) or `error`;
  - miles: `readExpenseSources` (already reports each mile source as `ok`, `not_ready` or `error`).
- Today is the interpreter's profile-zone date from the existing `interpreterToday` (`src/lib/invoicing/guard.ts`); `readExpenseSources` does
  not provide one. A requested year outside the list falls back to the current one.
- `loadExpenses` is not reused: it reports everything, miles included, as not ready when the 0018 table is missing; the loader calls
  `readExpenses` and `readExpenseSources` separately so each source fails on its own.

### Screen

- Heading "Quarterly summary", the "‹ My work" back link, a one-line description, the year selector (the house `Dropdown`; choosing a year
  updates `?year=`), and the set-aside field ("Set aside (optional)", suffix "%", hint "Your own percentage, saved in this browser.").
- Four quarter cards: a 4-column grid from `lg`, two columns from `sm`, stacked on a phone; then a year total card across the full width.
- Each card: "Q1" and "Jan–Mar", a "This quarter" tag on the current one; future quarters are dimmed and show "Not started" instead of figures.
  Rows: Collected from your invoices (amount and "n paid"), Expenses logged (amount and count), Counted miles (combined, with agency and
  personal below), and, when a percentage is set, the set-aside sentence.
- Unavailable sources say why in place of the figure: "Invoices not set up yet", "Expenses not set up yet", "Miles unavailable", or "Could not
  be loaded." The Expenses card's miles note (`MILES_NOTE`) is shown under the cards.
- `TAX_NOTICE` and `MILES_NOTE` come from a `"use client"` module, so they are rendered inside the client summary component, not the server page.
- A year with nothing recorded shows the cards with $0.00 and 0.0 mi and the line "Nothing recorded for 2026 yet."
- "Your own estimate. Not tax advice." sits with the set-aside (under the field and on each set-aside line's card footer); the notice at the
  bottom is the Expenses tab's existing `TAX_NOTICE` alone (it already begins "Not tax advice."), so the page never says it twice in one place.
- Pro lapsed: shown in full (read only, like every other reading screen).

### Set-aside storage

- `src/hooks/useSetAsidePercent.ts`: reads `localStorage["terpdesk.setAsidePercent"]` after mount (so the server render never differs),
  writes on change, removes it when cleared; every access is wrapped so a blocked storage (private mode) only means it is not remembered.

## Edge cases

- 31 Mar vs 1 Apr, 30 Jun vs 1 Jul, 30 Sep vs 1 Oct, 31 Dec vs 1 Jan: the right quarter and year.
- An invoice paid in January for December work counts in Q1 of the new year (cash basis, by `paid_on`).
- A void invoice, a draft, a sent but unpaid invoice: never counted.
- Set-aside 0% shows $0.00; 100% equals income; 33.33% on odd cents rounds half up per quarter.
- Expense or invoice tables missing, a mile source missing: each shows its own note; the others still render.

## Verification

- Unit tests first for every rule above, the loader's independent failures (a missing invoices table with expenses fine), and markup tests
  for the cards (unavailable notes, the set-aside sentence, future quarters, the note copy).
- Headless Chrome on a throwaway copy of `terpdesk_shots` (dropped afterwards; `terpdesk_demo` and production untouched), at 1280 and 390:
  empty state, populated quarters across two years, year switching, the set-aside input (persists after reload, invalid input message),
  no sideways scroll at 390; and a second copy without 0022 for "Invoices not set up yet".
- Full suite, lint, type check and build; one whole-branch review and one fix pass; stop before merging.

## Decision log

- 2026-12-10: owner locked reuse of the Expenses miles, the untouched Expenses card, `paid_on` grouping labelled "Collected from your
  invoices", calendar quarters, `localStorage`, read access when Pro has lapsed, and set-aside on collected income (A).
- 2026-12-10, builder check: future quarters with records show figures; year list = Expenses card years + paid years; `sumMiles` exported;
  the note is not repeated; today from `interpreterToday`; notice strings rendered client-side; a summary isolation scan.

## Left to the builder

- Icons and spacing within the rules above; whether the quarter and year cards share one component.
