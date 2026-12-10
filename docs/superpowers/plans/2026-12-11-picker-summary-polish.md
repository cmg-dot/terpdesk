# Job Picker and Quarterly Summary Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the New invoice job picker scannable with many jobs (search, signed-off filter, month headings, Show more) and make the quarterly summary self-explanatory (new intro, an unpaid-invoices hint, the set-aside hidden until asked for).

**Architecture:**
- **Pure rules:** the picker's filter, paging and grouping rules live in a new pure module, `src/lib/invoicing/jobPicker.ts`, unit-tested.
- **Picker screen:** the picker keeps its search, filter and page state locally. The builder's selection stays where it is (`useDraftBuilder`), so a filter can never change what is ticked.
- **Summary:** it gains one loader field (`unpaidSent`) and two small client components.
- **Data:** no database, schema or query changes.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Tailwind, node:test with `renderToStaticMarkup`, headless Chrome for the browser pass.

**Spec:** `docs/superpowers/specs/2026-12-11-picker-summary-polish-design.md`

**Branch:** `feat/picker-summary-polish` from `main`. The first commit carries this plan and the spec.

**Test command (one file):** `node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test <file>`. Written below as `T <file>`.

## Global Constraints

- **Data:** no database, schema, migration or loader-query changes. Production and `terpdesk_demo` stay untouched.
- **No em dashes** on invoice and summary screens. The en dash in "Jan–Mar" and the job time ranges stays.
- **Code:** TypeScript strict, no `any`; files under about 250 lines.
- **Exact copy:**
  - Search: placeholder "Search label or setting"; aria-label "Search jobs to invoice".
  - Pills: "All", "Signed off", "Not signed off", each followed by its count.
  - Counter: "{n} of 100 jobs", plus ", {h} hidden by your search" / ", {h} hidden by your filter" / ", {h} hidden by your search and filter" while h > 0.
  - Clearing: "Clear filters". No matches: "No jobs match your search or filter."
  - Paging: "Show {min(20, left)} more ({left} left)".
  - Summary intro: "Your freelance money by quarter: what you were paid on your invoices, what you spent, and miles driven. Handy when you set money aside for taxes or meet your accountant."
  - Set-aside: button "+ Estimate a set-aside". Remove button "Remove", aria-label "Remove the set-aside".
  - Unpaid hint: "1 invoice sent but not marked paid." / "{n} invoices sent but not marked paid.", then " Income counts an invoice once it is marked paid.", then the link "Go to invoices" to `/my-work/invoices`.
- **Page size:** 20 (`PICKER_PAGE`).
- **Local server:** explicit local `DATABASE_URL`, `DATABASE_SSL=disable`, `AWS_ENDPOINT_URL=http://127.0.0.1:9`, dummy AWS keys, `next dev`. Never port 3000 (Remotion).

## Review Focus

1. **Editing a draft whose ticked jobs are older than the newest 20:** every ticked job is visible without pressing Show more (Task 1, `pickerView` "a ticked job beyond the page"; Task 3 render test).
2. **Tick, search the job away, then save:** the saved invoice and the totals still include it (the selection never passes through `pickerView`; Task 3 asserts the totals bar total with a hidden ticked job).
3. **A job at 23:30 Pacific on Oct 31 (06:30 UTC Nov 1):** it sits under "October 2026", the month its own date line shows (Task 1).
4. **Pro lapsed:** search, filter and Show more still render and work; checkboxes are disabled (Task 3).
5. **Browser storage blocked or empty:** the summary shows "+ Estimate a set-aside", opening shows a blank field, nothing throws (Task 5, and `readStored`/`writeStored` already swallow errors).

---

### Task 1: Picker rules

**Files:**
- Create: `src/lib/invoicing/jobPicker.ts`
- Test: `tests/invoicing/jobPicker.test.ts`

**Interfaces:**
- Consumes: `matchesJobQuery(job, query)` from `src/lib/personalJobFilters.ts`; `PersonalJobView`; `SignoffMeta`.
- Produces:
  ```ts
  export type SignedFilter = "all" | "signed" | "unsigned";
  export const SIGNED_FILTERS: readonly SignedFilter[];                 // ["all", "signed", "unsigned"]
  export const SIGNED_FILTER_LABELS: Record<SignedFilter, string>;      // All / Signed off / Not signed off
  export const PICKER_PAGE = 20;
  export interface MonthGroup { key: string; heading: string; jobs: PersonalJobView[] }  // key "2026-10", heading "October 2026"
  export interface PickerView { groups: MonthGroup[]; counts: Record<SignedFilter, number>; matching: number; shown: number; left: number; hiddenTicked: number }
  export function pickerView(input: { jobs: readonly PersonalJobView[]; signoffs: Readonly<Record<string, SignoffMeta>>; selected: readonly string[]; query: string; signed: SignedFilter; pages: number }): PickerView;
  export function hiddenNote(hidden: number, query: string, signed: SignedFilter): string;
  ```

- [ ] **Step 1: Write the failing tests.**
  - **Fixture:** 45 jobs, newest first, built with `toPersonalJobView` in `America/Los_Angeles`:
    - 15 jobs in each of Nov, Oct and Sep 2026;
    - jobs 0 and 7 labelled "Dr. Lee follow-up", the rest "Clinic visit";
    - sign-offs for jobs 0, 1 and 2.
  - **Test cases:**
    - **"pages of 20":** with `pages` 1: `shown` 20, `left` 25, groups `[["2026-11", 15], ["2026-10", 5]]` as `[key, jobs.length]`, headings "November 2026" and "October 2026". With `pages` 2: `shown` 40, `left` 5. With `pages` 3: `shown` 45, `left` 0.
    - **"search matches label or setting":** `query` "lee" gives `matching` 2, and "  LEE  " gives the same. `query` "zzz" gives `matching` 0, `groups` `[]`, `left` 0.
    - **"signed filter and counts follow the search":** with no query, `counts` is `{ all: 45, signed: 3, unsigned: 42 }`, and `signed: "signed"` gives `matching` 3. With `query` "lee", `counts` is `{ all: 2, signed: 1, unsigned: 1 }`.
    - **"a ticked job beyond the page stays visible":** `selected` `[jobs[30].id]` with `pages` 1 gives `shown` 31 and `left` 14.
    - **"ticked jobs hidden by search are counted":** `selected` is jobs 0, 3 and 7; `query` "lee" gives `hiddenTicked` 1. A `selected` id not in `jobs` is not counted.
    - **"month uses the job's time zone":** a job from 2026-11-01T06:30Z to 07:30Z in America/Los_Angeles is grouped under key "2026-10", heading "October 2026".
    - **"hiddenNote wording":** each call returns:
      - `(0, "lee", "all")` → `""`
      - `(1, "lee", "all")` → `", 1 hidden by your search"`
      - `(2, "", "signed")` → `", 2 hidden by your filter"`
      - `(1, "x", "unsigned")` → `", 1 hidden by your search and filter"`
      - `(1, "   ", "signed")` → `", 1 hidden by your filter"` (a blank search is no search)
- [ ] **Step 2:** `T tests/invoicing/jobPicker.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `jobPicker.ts`.**
  - **Order:** keep the input order; jobs arrive newest first from `eligibleJobs`.
  - **Counts:** filter by query first; `counts` come from that list; then apply the signed filter.
  - **Shown:** `shown = min(matching, max(pages * PICKER_PAGE, lastTickedIndex + 1))`.
  - **Month:** a month key and heading from `Intl.DateTimeFormat("en-US", { timeZone: job.timeZone, year: "numeric", month: "long" / "2-digit" })` on `startsAt`. Group consecutive jobs.
- [ ] **Step 4:** `T tests/invoicing/jobPicker.test.ts`. Expected: PASS 7/7.
- [ ] **Step 5:** Commit `feat(invoices): job picker rules (search, signed filter, months, pages of 20)`.

### Task 2: Shared search field

**Files:**
- Create: `src/components/ui/SearchField.tsx`
- Modify: `src/components/myWork/MyWorkToolbar.tsx:31-58` (the inline search input becomes `<SearchField>`)
- Test: `tests/myWork/searchField.test.ts`

**Interfaces:**
- Produces: `export function SearchField(props: { value: string; onChange: (value: string) => void; placeholder: string; ariaLabel: string; maxLength: number }): JSX.Element`.
- **Behaviour** (moved from `MyWorkToolbar` unchanged):
  - the search icon;
  - `type="search"`;
  - "/" focuses the field via `useSlashToFocus`;
  - Escape clears the text, or blurs the field when it's already empty;
  - the clear button (aria-label "Clear search") shows while there is text, and the "/" key hint shows while it's empty;
  - the same classes as today.

- [ ] **Step 1: Write the failing tests.**
  - **"renders the field":** `SearchField` rendered with `value ""` has `type="search"`, the given placeholder and aria-label, `maxlength="100"`, and the "/" hint. It has no "Clear search".
  - **"clear button with text":** with `value "lee"` it has "Clear search" and no "/" hint.
  - **"My work toolbar keeps its search":** a `MyWorkToolbar` render still contains `placeholder="Search label or setting"` and `aria-label="Search personal jobs"`.
- [ ] **Step 2:** `T tests/myWork/searchField.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Create `SearchField` by moving the input block out of `MyWorkToolbar`, and use it there.
- [ ] **Step 4:** `T tests/myWork/searchField.test.ts tests/myWork/filters.test.ts tests/myWork/paging.test.ts`. Expected: all PASS.
- [ ] **Step 5:** Commit `refactor(ui): shared search field, used by My work`.

### Task 3: The picker screen

**Files:**
- Create:
  - `src/components/invoices/DraftJobFilters.tsx`: the search, pills and counter line, plus "Clear filters".
  - `src/components/invoices/DraftJobRow.tsx`: one row; label first.
- Modify: `src/components/invoices/DraftJobPicker.tsx`, which gets local state `{ query, signed, more: { view, pages } }`. It renders the groups and Show more, and "Show more" resets on view change as in `WebsiteRequestsBoard.tsx:51-55`.
- Test: `tests/invoicing/jobPickerUi.test.ts`

**Interfaces:**
- Consumes: `pickerView`, `hiddenNote`, `SIGNED_FILTERS`, `SIGNED_FILTER_LABELS`, `PICKER_PAGE` (Task 1); `SearchField` (Task 2); `MAX_JOB_QUERY`.
- The `DraftJobPicker` props are unchanged, so `DraftBuilder` and both pages are untouched.

**Rendering:**
- **Month headings:** `<h2>` with `data-month="2026-11"`.
- **Pills:** buttons with `aria-pressed` and `data-signed-filter`, in the My work pill style.
- **Counter:** keeps `data-job-count` and `aria-live="polite"`; its text is `` `${selected.length} of ${MAX_LINES} jobs${hiddenNote(...)}` ``.
- **Rows:** a row with a label shows the label (`data-job-label`) and then the `personalJobWhen` line. A row without one shows the `personalJobWhen` line first.
- **Show more:** the button carries `data-show-more`.
- **No matches:** the text and "Clear filters".

- [ ] **Step 1: Write the failing tests.**
  - **Fixture:** render `DraftBuilder` with the Task 1 fixture (45 jobs) and the `payer` from `livePaper.test.ts`.
  - **Test cases:**
    - **"label first, then the date":** job 0's row shows "Dr. Lee follow-up" before its `personalJobWhen` text. A job with label `""` starts with its `personalJobWhen` text.
    - **"months and the first 20":** there are exactly 20 `data-job-row`, `data-month="2026-11"` and `data-month="2026-10"`, and "Show 20 more (25 left)".
    - **"filter pills with counts":** the pills read "All" with 45, "Signed off" with 3, "Not signed off" with 42, and "All" has `aria-pressed="true"`.
    - **"search field":** `placeholder="Search label or setting"` and `aria-label="Search jobs to invoice"`.
    - **"a draft's older ticked job is shown and totalled":** `initialSelected [jobs[30].id]` renders job 30's row checked and 31 rows. The totals bar shows `formatCents` of that job's amount, and the counter reads "1 of 100 jobs".
    - **"lapsed Pro":** the search field and pills render; every checkbox is `disabled`.
    - **"no em dash":** the rendered markup contains no "—".
  - **Existing tests:** `tests/invoicing/builder.test.ts` ("2 of 100 jobs") and `livePaper.test.ts` ("rows use the card's date", "Signed off") must stay green unchanged.
- [ ] **Step 2:** `T tests/invoicing/jobPickerUi.test.ts`. Expected: FAIL (no `data-month`, no pills).
- [ ] **Step 3:** Implement `DraftJobFilters`, `DraftJobRow` and the `DraftJobPicker` wiring.
- [ ] **Step 4:** `T tests/invoicing/jobPickerUi.test.ts tests/invoicing/builder.test.ts tests/invoicing/livePaper.test.ts tests/invoicing/polish.test.ts`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat(invoices): search, signed-off filter, month headings and Show more in the job picker`.

### Task 4: Summary intro and the unpaid hint

**Files:**
- Modify:
  - `src/lib/summary/load.ts`: add `unpaidSent: number | null` to the `ok` variant. It is `invoices.value?.filter((i) => i.status === "sent").length ?? null`, so null whenever invoices could not be read.
  - `src/app/(interpreter)/my-work/summary/page.tsx:16`: the intro copy.
  - `src/components/myWork/summary/QuarterlySummary.tsx`: render `<UnpaidHint>` between the controls card and the "Nothing recorded" line.
- Create: `src/components/myWork/summary/UnpaidHint.tsx`
- Test: `tests/summary/load.test.ts`, `tests/summary/ui.test.ts`

**Interfaces:**
- Produces: `export function UnpaidHint({ count }: { count: number | null }): JSX.Element | null`. It renders `null` for `null` or `0`. Otherwise it is a `<p data-unpaid-hint>` in the `--tint` style with the exact copy, and a `next/link` to `/my-work/invoices`.

- [ ] **Step 1: Write the failing tests.**
  - **load.test, "counts sent invoices whatever their year":** the invoice rows are 2 sent (one dated 2025), 1 paid and 1 draft, so `unpaidSent` is 2. With `interpreter_invoices` failing "42P01", `unpaidSent` is null.
  - **ui.test:**
    - `UnpaidHint` with 1 shows "1 invoice sent but not marked paid. Income counts an invoice once it is marked paid." and `href="/my-work/invoices"`;
    - with 3 it shows "3 invoices sent but not marked paid.";
    - with 0 or null it renders `""`;
    - the page source contains the exact intro and no longer "What you collected, spent and drove".
- [ ] **Step 2:** `T tests/summary/load.test.ts tests/summary/ui.test.ts`. Expected: FAIL on the new cases only.
- [ ] **Step 3:** Implement the loader field, `UnpaidHint`, the wiring and the intro.
- [ ] **Step 4:** `T tests/summary/load.test.ts tests/summary/ui.test.ts tests/summary/quarters.test.ts`. Expected: all PASS.
- [ ] **Step 5:** Commit `feat(summary): plain-English intro and a hint for invoices sent but not marked paid`.

### Task 5: Set-aside behind a button

**Files:**
- Create: `src/components/myWork/summary/SetAsideControl.tsx`
- Modify: `src/components/myWork/summary/QuarterlySummary.tsx`. The set-aside block (lines 33-53) becomes `<SetAsideControl text={text} setText={setText} parsed={parsed} />`. The hook stays in `QuarterlySummary`, which still needs `parsed` for the cards.
- Test: `tests/summary/ui.test.ts`

**Interfaces:**
- Produces:
  - `export function SetAsideField(props: { text: string; parsed: ReturnType<typeof parseSetAside>; onChange: (t: string) => void; onRemove: () => void; autoFocus: boolean }): JSX.Element`. It is the label "Set aside (optional)", the input `id="summary-set-aside"` **with no placeholder**, the "%" sign, the hint or error (unchanged copy and roles), and the Remove button.
  - `export function SetAsideControl(props: { text: string; setText: (t: string) => void; parsed: ReturnType<typeof parseSetAside> }): JSX.Element`.
- **Behaviour:**
  - The field is open when `opened || text !== ""`. Otherwise it shows the "+ Estimate a set-aside" button (the `QUIET` pill style from `DraftJobPicker`).
  - Clicking the button opens the field with `autoFocus`.
  - Remove calls `setText("")` and closes the field.

- [ ] **Step 1: Write the failing tests.**
  - **"closed by default":** a `QuarterlySummary` render (stored text is `""` on the server) contains "+ Estimate a set-aside" and no `id="summary-set-aside"`.
  - **"the field is blank":** `SetAsideField` with text `""` renders `id="summary-set-aside"`, `value=""`, no `placeholder` attribute, the existing hint "Your own percentage, saved in this browser. Your own estimate. Not tax advice.", and a button with aria-label "Remove the set-aside".
  - **"an error still shows":** `SetAsideField` with text "abc" renders `role="alert"` and `aria-invalid="true"`.
- [ ] **Step 2:** `T tests/summary/ui.test.ts`. Expected: FAIL on the three new cases.
- [ ] **Step 3:** Implement `SetAsideControl.tsx` and wire it in.
- [ ] **Step 4:** Run `T tests/summary/ui.test.ts`, then `npm test`, `npx tsc --noEmit` and `npm run lint`. Expected: all green (record the suite count).
- [ ] **Step 5:** Commit `feat(summary): the set-aside estimate opens on request and starts blank`.

### Task 6: Browser pass (no commit)

On a throwaway copy, `CREATE DATABASE terpdesk_polish_e2e TEMPLATE terpdesk_shots`, with the tester password set inside the copy only. Run `next dev` on a free port with the local-only settings.

**Seed:** 45 completed personal jobs over Sep to Nov 2026 (two labelled "Dr. Lee follow-up", three signed off), one payer, 2 sent and 1 paid invoice.

**Checks** (a scratch script in the scratchpad), at 1280 and at 390:
- **P1:** 20 rows, the month headings, the label as the first line.
- **P2:** Show more, then 40 rows and "Show 5 more (5 left)".
- **P3:**
  - "/" focuses the search;
  - typing "lee" leaves 2 rows;
  - Escape clears the search.
- **P4:**
  - tick 3 jobs, then search one away;
  - the counter reads "3 of 100 jobs, 1 hidden by your search";
  - the totals bar still counts 3;
  - Save draft keeps 3 lines.
- **P5:** "Signed off" shows 3 rows. The "Not signed off" pill reads 42 and shows 20 rows plus "Show 20 more (22 left)".
- **P6:** a no-match search shows "No jobs match your search or filter."; Clear filters restores the list.
- **P7:** editing a draft that has job 31 ticked shows it checked without Show more.
- **S1:** the intro text.
- **S2:** "+ Estimate a set-aside" is shown and no input.
- **S3:**
  - click: the field is focused, blank, with no placeholder;
  - type 25: the set-aside rows appear;
  - reload: the field is open with 25.
- **S4:** Remove closes the field, and it stays closed after a reload.
- **S5:** the hint "2 invoices sent but not marked paid." and its link go to `/my-work/invoices`.
- **Both widths:** no horizontal scroll at 390; the totals bar doesn't cover Show more.

**Afterwards:** stop the server and drop the copy. Log each check in the ledger.

Then run the whole-branch review on the most capable model, make ONE fix pass (each fix test-first) and stop before merging.
