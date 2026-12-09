# Slice K: Quarterly Summary Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `/my-work/summary` page that shows, per calendar quarter of a chosen year and for the year, income collected from paid invoices, expenses logged and counted miles, with an optional browser-saved set-aside percentage applied to collected income.

**Architecture:** Pure rules in `src/lib/summary/` (quarter bucketing, years, set-aside parsing and rounding) with their own tests; a plain server loader that reads invoices, expenses and miles in parallel, each failing on its own; a server page plus one client component (year selector, set-aside field, cards). Nothing in the database changes.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Tailwind tokens, node:test with `renderToStaticMarkup` and the fake-db harness, playwright-core with installed Chrome.

**Spec:** `docs/superpowers/specs/2026-12-10-slice-k-quarterly-summary-design.md`

## Global Constraints

- No database, schema or migration change; no new server action.
- Tokens only (`--forest`, `--ink`, `--sage`, `--surface`, `--canvas`, `--banner-edge`, `--tint`, `--tint-ink`); no hex in components; no Tailwind class strings in `src/lib` or `src/hooks` (`tests/tailwindContent.test.ts`); files under about 250 lines.
- No em dashes in these screens. Exact copy: "Collected from your invoices", "Expenses logged", "Counted miles", "This quarter", "Not started", "Invoices not set up yet", "Expenses not set up yet", "Miles unavailable", "Could not be loaded.", "Your own estimate. Not tax advice.", "Enter a percentage from 0 to 100.", "Set aside (optional)", "Your own percentage, saved in this browser.", "Nothing recorded for {year} yet.", set-aside sentence `{pct}% of {income} collected = {amount}`. Quarter labels Q1 "Jan–Mar", Q2 "Apr–Jun", Q3 "Jul–Sep", Q4 "Oct–Dec" (en dashes).
- Miles use the Expenses card's definition and rounding (`sumMiles`, exported from `src/lib/expenses.ts`); the Expenses tab and its card are otherwise untouched.
- A source that could not be read is `null` and says why; never $0.00 or 0.0 mi.
- `min-h-11` touch targets on a phone; no sideways scroll at 390.
- Test command, `T <file>`: `node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test <file>`. Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Ledger: `.superpowers/sdd/2026-12-10-slice-k-quarterly-summary/progress.md`.

## Review Focus

1. A quarter boundary in the wrong quarter (31 Mar / 1 Apr, 30 Jun / 1 Jul, 30 Sep / 1 Oct, 31 Dec / 1 Jan of the next year). Pinned in Task 1 (`quarterOf boundaries`).
2. The year's set-aside not equal to the sum of the quarters' set-asides when each rounds (33.33% on odd cents). Pinned in Task 2 (`year set-aside is the sum of the quarters`).
3. A missing invoices table shown as $0.00, or taking expenses and miles down with it. Pinned in Task 3 (`invoices not set up, expenses and miles still shown`).
4. A future quarter with an early-dated expense hidden while counted in the year. Pinned in Task 1 (`a future quarter with records shows them`).
5. Blocked `localStorage` (private mode) breaking the page. Pinned in Task 4 (`storage that throws only means not remembered`).

---

### Task 1: Quarter rules

**Files:**
- Create: `src/lib/summary/quarters.ts`
- Modify: `src/lib/expenses.ts` (`export` on `sumMiles` only)
- Test: `tests/summary/quarters.test.ts`

**Interfaces:**
- Consumes: `ExpenseView`, `TaxMiles`, `taxYears`, `sumMiles` (`src/lib/expenses.ts`); `InvoiceSummary` (`src/lib/invoicing/types.ts`).
- Produces:
  - `type Quarter = 1 | 2 | 3 | 4`; `QUARTER_LABELS: Record<Quarter, string>`; `quarterOf(day: string): Quarter`.
  - `type SourceStatus = "ok" | "not_ready" | "error"`.
  - `interface PeriodFigures { incomeCents: number | null; paidCount: number; expenseCents: number | null; expenseCount: number; agencyMiles: number | null; personalMiles: number | null; combinedMiles: number | null }`.
  - `interface QuarterSummary extends PeriodFigures { quarter: Quarter; label: string; range: string; state: "past" | "current" | "future"; empty: boolean }`.
  - `interface YearSummaryByQuarter { year: number; quarters: QuarterSummary[]; total: PeriodFigures }`.
  - `summarizeQuarters(input: { year: number; today: string; invoices: InvoiceSummary[] | null; expenses: ExpenseView[] | null; miles: TaxMiles }): YearSummaryByQuarter` (null invoices or expenses = that source unreadable).
  - `summaryYears(invoices: InvoiceSummary[] | null, expenses: ExpenseView[] | null, miles: TaxMiles, currentYear: number): number[]` (= `taxYears(expenses ?? [], miles, currentYear)` ∪ years of paid `paidOn`, newest first).

- [ ] **Step 1: Write the failing tests** in `tests/summary/quarters.test.ts`:
  - `quarterOf boundaries`: `"2026-03-31"→1`, `"2026-04-01"→2`, `"2026-06-30"→2`, `"2026-07-01"→3`, `"2026-09-30"→3`, `"2026-10-01"→4`, `"2026-12-31"→4`, `"2027-01-01"→1`; labels and ranges exact.
  - `only paid invoices count, by paid_on`: invoices paid 2026-03-31 ($100.00) and 2026-04-01 ($250.50), one `sent`, one `void`, one `draft`, one paid in 2025 → Q1 10000 / 1 paid, Q2 25050 / 1, Q3 and Q4 0 / 0, total 35050 / 2.
  - `expenses by spent_on in whole cents`: 3 expenses (1999, 1, 500 cents) across Q1/Q1/Q4 → Q1 2000 / 2, Q4 500 / 1, total 2500 / 3.
  - `miles match the Expenses card`: agency approved {2026-02-10: 12.35}, pending {2026-02-11: 5} (not counted), personal {2026-05-01: 8.5} → Q1 agency 12.4, Q2 personal 8.5, total combined equals `summarizeYear(expenses, miles, 2026).combinedMiles`.
  - `unreadable sources are null, never zero`: invoices `null` → every `incomeCents` null; personal miles `{status:"not_ready"}` → personal null and combined null, agency still numbers.
  - `states against today`: today `"2026-05-14"` → Q1 past, Q2 current, Q3 and Q4 future; year 2025 → all past; year 2027 → all future.
  - `a future quarter with records shows them`: today `"2026-03-31"`, an expense dated `"2026-04-01"` → Q2 `state "future"`, `empty false`, `expenseCents` set, and the total includes it; Q3 `empty true`.
  - `years`: paid invoice in 2024, expense in 2025, current 2026 → `[2026, 2025, 2024]`; a sent invoice's `paidOn` null adds nothing.
- [ ] **Step 2: Run** `T tests/summary/quarters.test.ts`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement** `quarters.ts` and export `sumMiles`. A quarter is `empty` when it has no paid invoice, no expense and zero (or null) miles.
- [ ] **Step 4: Run** `T tests/summary/quarters.test.ts` and `T "tests/expenses/*.test.ts"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(summary): quarter rules for income, expenses and miles`.

### Task 2: Set-aside rules

**Files:**
- Create: `src/lib/summary/setAside.ts`
- Test: `tests/summary/setAside.test.ts`

**Interfaces:**
- Produces:
  - `type SetAsideParse = { ok: true; basisPoints: number | null; shown: string } | { ok: false; error: string }` (`null` = off; `shown` = the percent as displayed, trailing zeros trimmed).
  - `parseSetAside(text: string): SetAsideParse`.
  - `setAsideCents(incomeCents: number, basisPoints: number): number` = `Math.round(incomeCents * basisPoints / 10000)`.
  - `yearSetAsideCents(quarterIncome: readonly (number | null)[], basisPoints: number): number | null` (sum of quarter set-asides; null if any income is null).
  - `setAsideSentence(shown: string, incomeCents: number, basisPoints: number): string` → `25% of $4,200.00 collected = $1,050.00`.
- [ ] **Step 1: Write the failing tests**:
  - `parsing`: `""`/`"  "` → ok, null; `"25"`, `"25%"`, `" 25 % "` → 2500, shown "25"; `"22.5"` → 2250 shown "22.5"; `"22.50"` → shown "22.5"; `"0"` → 0; `"100"` → 10000; `"100.01"`, `"-1"`, `"abc"`, `"12.345"`, `"1e2"` → error "Enter a percentage from 0 to 100."
  - `whole cents, half up`: `setAsideCents(420000, 2500) = 105000`; `setAsideCents(1, 5000) = 1`; `setAsideCents(333, 3333) = 111`; `setAsideCents(0, 2500) = 0`; `setAsideCents(12345, 10000) = 12345`.
  - `year set-aside is the sum of the quarters`: incomes `[1001, 1001, 1001, 0]` at 3333 → `334+334+334+0 = 1002`, and `yearSetAsideCents([1, null, 0, 0], 2500) = null`.
  - `the sentence`: `setAsideSentence("25", 420000, 2500) === "25% of $4,200.00 collected = $1,050.00"`.
- [ ] **Step 2: Run** `T tests/summary/setAside.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `setAside.ts` (regex `^\d{1,3}(\.\d{1,2})?$` after trimming spaces and a trailing `%`; then range-check).
- [ ] **Step 4: Run** `T tests/summary/setAside.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(summary): set-aside percentage rules`.

### Task 3: Loader with independent fail-safes

**Files:**
- Create: `src/lib/summary/load.ts`
- Test: `tests/summary/load.test.ts`

**Interfaces:**
- Consumes: `requireInterpreter`, `listInvoices`, `readExpenses`, `readExpenseSources`, `interpreterToday`, `isMissingTable`, `logError`; Task 1's `summarizeQuarters`, `summaryYears`.
- Produces: `type SummaryData = { status: "not_linked" } | { status: "ok"; year: number; years: number[]; today: string; summary: YearSummaryByQuarter; sources: { invoices: SourceStatus; expenses: SourceStatus } & { agencyMiles: SourceStatus; personalMiles: SourceStatus } }`; `loadQuarterlySummary(requestedYear?: string): Promise<SummaryData>`.
- [ ] **Step 1: Write the failing tests** (fake-db harness, `state.session = interpreter(ME)` as `tests/invoicing/setup.test.ts` does):
  - `invoices not set up, expenses and miles still shown`: `state.errors.interpreter_invoices = pgError("42P01")`, one expense row → `sources.invoices "not_ready"`, `summary.total.incomeCents null`, `sources.expenses "ok"`, `summary.total.expenseCents` = the row's amount.
  - `expenses not set up`: `interpreter_expenses` 42P01 → `sources.expenses "not_ready"`, `expenseCents` null; invoices still `ok`.
  - `another error is "error", logged, not thrown`: invoices throw a plain Error → `sources.invoices "error"`.
  - `the year`: `requestedYear "2025"` with data in 2025 → `year 2025`; `"abc"` or a year not in `years` → the current year from `today`.
  - `not linked`: no session → `{ status: "not_linked" }`.
- [ ] **Step 2: Run** `T tests/summary/load.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `loadQuarterlySummary`: the three sources and `interpreterToday` in `Promise.all`, each source wrapped (`isMissingTable` → `not_ready`, other → `logError` + `error`); mile statuses from `readExpenseSources`.
- [ ] **Step 4: Run** `T tests/summary/load.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(summary): loader where each source fails on its own`.

### Task 4: The page, the cards, the set-aside field and the My work link

**Files:**
- Create: `src/app/(interpreter)/my-work/summary/page.tsx`, `src/components/myWork/summary/QuarterlySummary.tsx`, `src/components/myWork/summary/PeriodCard.tsx`, `src/hooks/useSetAsidePercent.ts`
- Modify: `src/components/myWork/MyWorkTabs.tsx` (a "Summary" link after "Invoices", outside the tab list)
- Test: `tests/summary/ui.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3; `BackToInvoices` (`href="/my-work" label="My work" ariaLabel="Back to My work"`); `Dropdown`; `TAX_NOTICE`, `MILES_NOTE` (`TaxSummaryCard.tsx`, rendered client-side).
- Produces:
  - `useSetAsidePercent(): { text: string; setText: (t: string) => void }` — reads `localStorage["terpdesk.setAsidePercent"]` after mount; writes on change; removes on empty; every access in try/catch.
  - `QuarterlySummary({ data }: { data: Extract<SummaryData, { status: "ok" }> })` (client): heading row, year `Dropdown` (`id="summary-year"`, changing it calls `router.push("/my-work/summary?year=" + y)`), set-aside field (`id="summary-set-aside"`, suffix "%", hint, error under it), four `PeriodCard`s (`grid gap-3 sm:grid-cols-2 lg:grid-cols-4`), the year `PeriodCard`, `MILES_NOTE`, `TAX_NOTICE`.
  - `PeriodCard({ title, subtitle, figures, state?, sources, setAside })` — rows with `data-row="income" | "expenses" | "miles"`, the set-aside line `data-row="set-aside"` followed by "Your own estimate. Not tax advice."; future + empty → "Not started" and no rows; current → "This quarter" tag.
- [ ] **Step 1: Write the failing tests** in `tests/summary/ui.test.ts`:
  - `a quarter card shows its three figures`: income $350.50 with "2 paid", expenses $25.00 with "3 logged", miles "21.0 mi" with "Agency 12.4 · Personal 8.6".
  - `unavailable sources say why`: `sources.invoices "not_ready"` → "Invoices not set up yet" in place of the amount, no "$0.00" in the income row; `"error"` → "Could not be loaded."; miles null → "Miles unavailable".
  - `future and current quarters`: future empty → "Not started" and no `data-row`; future with records → rows shown; current → "This quarter".
  - `the set-aside line`: with basis points 2500 and income 420000 → `25% of $4,200.00 collected = $1,050.00` and "Your own estimate. Not tax advice."; without a percentage → no `data-row="set-aside"`.
  - `storage that throws only means not remembered`: `useSetAsidePercent`'s read/write helpers (exported `readStored(storage)` / `writeStored(storage, text)`) with a storage whose methods throw return "" / do nothing, without throwing.
  - `no em dash anywhere on the page`: rendered `QuarterlySummary` (with `next/navigation` mocked) has no U+2014.
  - `My work links to Summary outside the tab list`: `MyWorkTabs` markup has `href="/my-work/summary"` and the `role="tablist"` element does not contain it.
  - `agency code never imports the summary`: no file under the agency folders of `tests/invoicing/agencyPaths.test.ts` (`src/app/(dashboard)`, `src/lib/billing`, `src/components/billing`, `src/app/api/billing`, `src/app/api/intake`, `src/app/api/verification-pdf`, `src/lib/verificationPdf`, `src/components/requests`, `src/components/features`, `src/components/interpreters`) matches `/@\/lib\/summary|@\/components\/myWork\/summary/`.
- [ ] **Step 2: Run** `T tests/summary/ui.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the hook, the two components, the page (`force-dynamic`, metadata "Quarterly summary | terpDESK", the `max-w-[1000px]` container, `BackToInvoices` back to My work, `InvoicesNotice`-style not-linked notice), and the My work link.
- [ ] **Step 4: Run** `T tests/summary/ui.test.ts`, `T "tests/summary/*.test.ts"`, `T "tests/expenses/*.test.ts"`, `T "tests/myWork/*.test.ts"`, `T "tests/invoicing/*.test.ts"`, then `npm test`, `npm run lint`, `npx tsc --noEmit`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(summary): quarterly summary page with a set-aside estimate`.

### Task 5: Browser pass on throwaway copies

**Files:** scratch only (session scratchpad).

- [ ] **Step 1:** Copy A: `terpdesk_summary_verify` from `terpdesk_shots` with the real `0022` and `0023`; reset the test interpreter's password; seed for that interpreter paid invoices (paid 2026-03-31, 2026-04-01, 2025-11-03), a sent and a void one, expenses across quarters of 2026 and one in 2025, personal jobs with counted miles. Copy B: `terpdesk_summary_noinv` from `terpdesk_shots` without `0022` (its invoice tables dropped).
- [ ] **Step 2:** Dev server on port 3931 against each copy in turn (`DATABASE_SSL=disable`, dead `AWS_ENDPOINT_URL`, dummy keys, `EMAIL_SILENT_MODE=true`).
- [ ] **Step 3:** Checks at 1280 and 390, each printed PASS/FAIL with the values seen:
  1. My work shows a Summary link; it opens `/my-work/summary`; "‹ My work" goes back.
  2. Copy A 2026: Q1 and Q2 income match the seeded paid invoices; Q1–Q4 expenses and miles match; the year total adds up.
  3. Year switch to 2025: the address becomes `?year=2025` and the 2025 figures show; reload keeps 2025.
  4. Set-aside: typing 25 shows the sentence on cards with income; "abc" shows "Enter a percentage from 0 to 100."; reload keeps 25; clearing removes the lines.
  5. Empty state: an interpreter with no records sees "Nothing recorded for 2026 yet." and $0.00 cards.
  6. Copy B: income says "Invoices not set up yet" while expenses and miles show.
  7. No sideways scroll at 390; four cards in one row at 1280.
- [ ] **Step 4:** Stop the server; drop both copies; confirm local databases are back to `terpdesk, terpdesk_shots`.
- [ ] **Step 5:** Ledger the results; a FAIL that is a code bug goes back to its task with a failing test first.
