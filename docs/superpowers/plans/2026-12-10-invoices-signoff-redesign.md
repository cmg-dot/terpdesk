# Invoices and Sign-off UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Slice I (invoices) and Slice J (sign-off) a first-run and repeat-use experience fit for the Pro launch: a shared Sheet, sub-tabs, a setup checklist, a live-paper builder, scannable rate cards, a sign-off sheet with a pinned footer, and clear job-card states.

**Architecture:** One portal-based `Sheet` (Framer Motion, focus trap, scroll lock, house scrollbar) serves Add payer, the sign-off and the phone's paper preview. The invoice sub-pages move into an `invoices/(tabs)` route group whose layout draws a link sub-nav. Every new rule (setup steps, rate pills, the live paper, what a sign-off still needs, the job badge) is a pure function in `src/lib` with its own test; components only draw them.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Tailwind 3.4 with the CSS tokens, Framer Motion 13, lucide-react, node:test with `renderToStaticMarkup`, playwright-core with installed Chrome for the browser pass.

**Spec:** `docs/superpowers/specs/2026-12-10-invoices-signoff-redesign-design.md`

## Global Constraints

- No database, schema or migration change. Loaders may return more of what existing store functions read.
- No change to invoice math, numbering, locking, sending, the PDF (`lib/invoicing/pdf.ts`, `layout.ts`, `signoffPages.ts`) or the sign-off rules. The PDF keeps `MM/DD/YYYY`.
- No new dependency. Tokens only (`--forest`, `--ink`, `--sage`, `--surface`, `--canvas`, `--banner-edge`, `--tint`, `--tint-ink`), never a hex in a component. Files stay under about 250 lines.
- Tailwind scans only `pages/`, `components/` and `app/` (`tests/tailwindContent.test.ts`): no class strings in `src/lib` or `src/hooks`; the pure helpers return data and text only.
- Every scroll area touched uses `SCROLLBAR_CLASS` (`src/components/ui/popoverStyles.ts`); a horizontal one also adds `[&::-webkit-scrollbar]:h-2`.
- Touch targets `min-h-11` on a phone. Motion honours `useReducedMotion()` (no movement, opacity at most).
- Every new action respects `useProLocked()`: lapsed hides New invoice, Add payer, the checklist, Get sign-off and the Ready badge; reading, Download PDF, Mark paid and Undo paid stay.
- Sign-off code lives only in `src/lib/signoffs/**` and `src/components/myWork/**` (plus the invoicing files the isolation scans already allow). `Sheet`, `useModalLock` and `src/lib/focusTrap.ts` import nothing from sign-offs or invoicing. `tests/signoffs/agencyPaths.test.ts` and `tests/invoicing/agencyPaths.test.ts` stay green unchanged.
- Test command, used below as `T <file>`: `node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test <file>`. Markup tests render with `renderToStaticMarkup` and set `globalThis.React`, as `tests/signoffs/ui.test.ts` does; Pro-lapsed renders wrap in `ProProvider` as `tests/invoicing/ui.test.ts` does.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Ledger lives in `.superpowers/sdd/2026-12-10-invoices-signoff-redesign/progress.md`.
- Copy fixed by the spec (exact strings): sub-nav `Invoices` / `Payers & Rates` / `Business Details`; badges `Ready for sign-off` / `Signed off`; `Hours locked: the date, times, time zone, break and setting can't be changed while signed.`; `Signature pictures appear on the saved draft and the PDF.`; `Couldn't load this signature. Refresh to try again.`; `On invoice INV-0047. Remove it from the invoice first.` (label substituted) and `On a draft invoice. Remove it from the draft first.`

## Review Focus

1. A live paper total that differs by a cent from the saved draft when rounding and minimums apply (61 min worked, 15-min rounding, 2 h minimum, miles): the paper must equal `draftPreview` and the server. Pinned in Task 5 (`draftPaper matches draftPreview under rounding and minimums`).
2. Escape or a backdrop tap on a sheet holding typed payer data or a drawn signature: nothing is lost; only the close button and Cancel close it. Pinned in Task 1 (`shouldDismiss`) and Task 7 (sign-off `canDismiss`).
3. Pro lapsed: any new button that would only fail (checklist actions, Add payer, Save in the totals bar, Ready badge). Pinned in Tasks 4, 5 and 8 with lapsed renders.
4. The 14-day boundary and in-progress jobs for "Ready for sign-off" (ended exactly 14 days ago, ends in the future, on a sent invoice). Pinned in Task 8 (`signoffBadge` cases).
5. Focus after a sheet closes when its trigger is gone (the checklist's Add payer step disappears once a payer exists): focus must land on the page heading, not `<body>`. Pinned in Task 1 (`returnFocusTarget`).

---

### Task 1: Shared Sheet and modal lock

**Files:**
- Create: `src/lib/focusTrap.ts`, `src/hooks/useModalLock.ts`, `src/components/ui/Sheet.tsx`
- Modify: `src/components/ui/dialog.tsx` (scroll area gets `SCROLLBAR_CLASS`)
- Test: `tests/ui/sheet.test.ts`

**Interfaces:**
- Produces (pure, `src/lib/focusTrap.ts`):
  - `wrapFocusIndex(current: number, count: number, back: boolean): number` (Tab past the last goes to 0; Shift+Tab before 0 goes to `count - 1`; `count === 0` returns -1).
  - `shouldDismiss(reason: "escape" | "backdrop" | "button", canDismiss?: () => boolean): boolean` (`"button"` always true; others ask `canDismiss`, default true).
  - `returnFocusTarget(previous: HTMLElement | null, fallback: HTMLElement | null): HTMLElement | null` (previous if still connected to the document, else fallback).
- Produces (`useModalLock(open: boolean, panel: RefObject<HTMLElement>, initialFocus: RefObject<HTMLElement>): void`): locks body scroll (restores overflow and scroll position), traps Tab, focuses `initialFocus` on open, returns focus with `returnFocusTarget(previous, document.querySelector("main h1"))` on close.
- Produces (`Sheet.tsx`):
  - `interface SheetProps { open: boolean; onClose: () => void; canDismiss?: () => boolean; title: string; description?: ReactNode; size?: "md" | "lg"; footer?: ReactNode; children: ReactNode }` (`md` = `sm:max-w-[480px]`, `lg` = `sm:max-w-[640px]`).
  - `SheetPanel(props: SheetProps & { titleRef?: RefObject<HTMLHeadingElement> })`: the panel without portal or animation wrapper (for tests and reuse).
  - `Sheet(props: SheetProps)`: portal into `document.body` (mounted after hydration, as `SignoffSheet` does today) + `AnimatePresence`; from `sm` a right drawer with a backdrop, below `sm` full screen; slide 200 ms ease-out, reduced motion = opacity only.

- [ ] **Step 1: Write the failing tests** in `tests/ui/sheet.test.ts`:
  - `wrapFocusIndex wraps both ways`: `(2,3,false)→0`, `(0,3,true)→2`, `(1,3,false)→2`, `(0,0,false)→-1`.
  - `shouldDismiss keeps typed work`: `("button", () => false)→true`; `("escape", () => false)→false`; `("backdrop", () => false)→false`; `("escape")→true`.
  - `returnFocusTarget falls back when the trigger is gone`: a fake `{ isConnected: false }` previous returns the fallback; `{ isConnected: true }` returns previous; `(null, null)→null`.
  - `SheetPanel is a labelled modal dialog with the house scrollbar`: markup has `role="dialog"`, `aria-modal="true"`, `aria-labelledby` equal to the `<h2>`'s id, the title text, a button named `Close`, the body element's class contains `[scrollbar-width:thin]` and `[scrollbar-gutter:stable]`, and the footer renders inside a `data-sheet-footer` element when given.
  - `dialog.tsx uses the house scrollbar`: source of `src/components/ui/dialog.tsx` contains `SCROLLBAR_CLASS`.
- [ ] **Step 2: Run** `T tests/ui/sheet.test.ts`. Expected: FAIL (modules not found).
- [ ] **Step 3: Implement** `src/lib/focusTrap.ts`, `src/hooks/useModalLock.ts`, `src/components/ui/Sheet.tsx` with the interfaces above; add `SCROLLBAR_CLASS` to `SCROLL_CLASSES` in `dialog.tsx`. Escape calls `shouldDismiss("escape", canDismiss)`; the backdrop calls `shouldDismiss("backdrop", …)`; the Close button calls `onClose` directly.
- [ ] **Step 4: Run** `T tests/ui/sheet.test.ts`. Expected: PASS. Then `npx tsc --noEmit` and `npm run lint`: clean.
- [ ] **Step 5: Commit** `feat(ui): shared Sheet with focus trap, scroll lock and the house scrollbar`.

### Task 2: Invoices sub-nav, Business Details tab, links and scrollbars

**Files:**
- Move (git mv): `src/app/(interpreter)/my-work/invoices/page.tsx` → `invoices/(tabs)/page.tsx`; `invoices/payers/page.tsx` → `invoices/(tabs)/payers/page.tsx`
- Create: `invoices/(tabs)/layout.tsx`, `invoices/(tabs)/business/page.tsx`, `src/components/invoices/InvoicesSubNav.tsx`, `src/components/invoices/BackToInvoices.tsx`
- Modify: `src/lib/invoicing/load.ts` (add `loadBusinessPage`), `src/components/invoices/PayersPageClient.tsx` (payers only), `src/components/myWork/MyWorkTabs.tsx`, `invoices/new/page.tsx`, `invoices/[id]/edit/page.tsx`, `src/components/invoices/InvoiceDetailView.tsx`, `src/components/invoices/InvoicePreview.tsx` (table scroll gets the scrollbar)
- Test: `tests/invoicing/navigation.test.ts`

**Interfaces:**
- Produces: `loadBusinessPage(): Promise<{ status: "ok"; settings: SettingsView | null; numberingStarted: boolean } | { status: Problem }>` (same reads as `loadPayersPage`, minus payers).
- Produces: `InvoicesSubNav()` (client; `usePathname`): links `/my-work/invoices` "Invoices", `/my-work/invoices/payers` "Payers & Rates", `/my-work/invoices/business` "Business Details"; the current one has `aria-current="page"`, a 2 px `--forest` underline and `--ink` text; others `--sage`; wrapper `<nav aria-label="Invoices sections">`, horizontally scrollable with the house scrollbar.
- Produces: `BackToInvoices()`: a quiet button-styled link to `/my-work/invoices`, `ChevronLeft` icon + "Invoices", `aria-label="Back to invoices"`.
- Layout: `invoices/(tabs)/layout.tsx` renders the `max-w-[1000px]` container, `<h1>Invoices</h1>`, the privacy line ("Invoices for the work you do on your own, built from your personal jobs. Private to you: agencies never see them."), `InvoicesSubNav`, then `children`. The tab pages drop their own container, heading and "All invoices" link.

- [ ] **Step 1: Write the failing tests** in `tests/invoicing/navigation.test.ts`:
  - `the three tabs are pages under one layout`: files `(tabs)/page.tsx`, `(tabs)/payers/page.tsx`, `(tabs)/business/page.tsx`, `(tabs)/layout.tsx` exist; the old `invoices/page.tsx` and `invoices/payers/page.tsx` do not; the layout source contains `InvoicesSubNav`.
  - `the sub-nav marks the current page`: with `next/navigation` mocked (`mock.module`, `usePathname: () => "/my-work/invoices/payers"`), markup has exactly one `aria-current="page"`, on the `Payers &amp; Rates` link, and the three hrefs in order.
  - `no bare "All invoices" link remains`: no file under `src/app/(interpreter)/my-work/invoices` or `src/components/invoices` contains `All invoices`; `new/page.tsx`, `[id]/edit/page.tsx` and `InvoiceDetailView.tsx` contain `BackToInvoices`.
  - `My work's Invoices link is outside the tab list`: rendered `MyWorkTabs` markup — the `role="tablist"` element's inner HTML has no `href="/my-work/invoices"`, and the markup still has that link.
  - `the business page shows only business details`: `(tabs)/business/page.tsx` source uses `loadBusinessPage` and `BusinessDetailsForm`; `PayersPageClient.tsx` source no longer contains `BusinessDetailsForm`.
  - `the invoice table scrolls with the house scrollbar`: `InvoicePreview.tsx` source contains `SCROLLBAR_CLASS` and `[&::-webkit-scrollbar]:h-2`.
- [ ] **Step 2: Run** `T tests/invoicing/navigation.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the moves, layout, sub-nav, back link, `loadBusinessPage`, the business page (`BusinessDetailsForm` with `onSaved={router.refresh}` through a tiny client wrapper in `components/invoices`), `PayersPageClient` without business details, and `MyWorkTabs` with the link after the tablist (same pill style, `role` absent).
- [ ] **Step 4: Run** `T tests/invoicing/navigation.test.ts`, then `T "tests/invoicing/*.test.ts"` and `T "tests/myWork/*.test.ts"` (fix only tests that pinned the old "All invoices" link or file paths, each fix ledgered as a ruling). Expected: PASS; `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `feat(invoices): sub-nav tabs, Business Details page, back links and styled scroll areas`.

### Task 3: Payers & Rates: rate pills and the payer sheet

**Files:**
- Create: `src/lib/invoicing/rateCard.ts`, `src/components/invoices/RateCardPills.tsx`, `src/components/invoices/PayerSheet.tsx`
- Modify: `src/components/invoices/PayerList.tsx`, `src/components/invoices/PayersPageClient.tsx`, `src/components/invoices/PayerForm.tsx` (optional `onDirty?: (dirty: boolean) => void`, called when values first differ from `initial`)
- Test: `tests/invoicing/rateCard.test.ts`

**Interfaces:**
- Produces: `rateCardPills(p: Pick<PayerView, "hourlyCents" | "minimumMinutes" | "roundingMinutes" | "mileageRateTenths" | "terms">): string[]` — in order: `${formatCents(hourlyCents)} / hr`; `No minimum` or `${hoursLabel(minimumMinutes)} minimum`; `Billed to the minute` (rounding 1) or `Rounds up to ${roundingMinutes} min`; `No mileage` or `${formatRate(mileageRateTenths / 10)} / mi`; `TERMS_LABELS[terms]`.
- Produces: `PayerSheet({ open, editing, onClose, onSaved }: { open: boolean; editing: PayerView | null; onClose: () => void; onSaved: (id: string) => void })` — `Sheet` size `md`, title "Add a payer" or "Edit payer", `PayerForm` inside, `canDismiss` = not dirty.

- [ ] **Step 1: Write the failing tests** in `tests/invoicing/rateCard.test.ts`:
  - `rate pills read like a rate card`: `{ hourlyCents: 9500, minimumMinutes: 120, roundingMinutes: 15, mileageRateTenths: 700, terms: "net_30" }` → `["$95.00 / hr", "2 h minimum", "Rounds up to 15 min", "$0.70 / mi", "Net 30"]`; `{ 8000, 0, 1, 0, "net_15" }` → `["$80.00 / hr", "No minimum", "Billed to the minute", "No mileage", "Net 15"]`.
  - `the payer list draws pills, not a sentence`: markup of `PayerList` with one payer has five elements with `data-rate-pill` and no text `per hour,`; the name element has `break-words`.
  - `adding and editing happen in the sheet`: `PayersPageClient.tsx` source contains `PayerSheet` and no inline `<PayerForm`.
  - `a lapsed interpreter gets no Add payer`: `PayersPageClient` rendered inside a lapsed `ProProvider` has no button named `Add a payer`.
- [ ] **Step 2: Run** `T tests/invoicing/rateCard.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `rateCard.ts`, `RateCardPills` (pills `rounded-full bg-[var(--tint)] text-[var(--tint-ink)] text-[12px] px-2.5 py-0.5`), `PayerSheet`, `PayerForm.onDirty`, and switch `PayerList`/`PayersPageClient` to them (Edit opens the sheet with that payer).
- [ ] **Step 4: Run** `T tests/invoicing/rateCard.test.ts` and `T "tests/invoicing/*.test.ts"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoices): rate cards as pills, add and edit payers in a sheet`.

### Task 4: First-time setup checklist and empty states

**Files:**
- Create: `src/lib/invoicing/setup.ts`, `src/components/invoices/InvoicesSetupChecklist.tsx`
- Modify: `src/lib/invoicing/load.ts` (`ListData` gains `setup`), `invoices/(tabs)/page.tsx`, `src/components/invoices/InvoiceList.tsx`, `src/components/invoices/DraftBuilder.tsx` (no-payer state opens `PayerSheet`)
- Test: `tests/invoicing/setup.test.ts`

**Interfaces:**
- Consumes: `PayerSheet` (Task 3).
- Produces: `interface SetupStep { id: "business" | "payer"; title: string; hint: string; done: boolean }`; `interface InvoicingSetup { steps: SetupStep[]; doneCount: number; complete: boolean }`; `invoicingSetup(settings: SettingsView | null, activePayerCount: number): InvoicingSetup`. Titles/hints: `Add your business details` / `Your business name and address are printed on every invoice.`; `Add a payer and its rate` / `A payer is the organization you bill, with the rate you charge it.` Business is done when `businessName.trim()` and `address.trim()` are both non-empty (Mark sent's rule, `writes.ts`).
- Produces: `ListData` ok branch `{ status: "ok"; invoices: InvoiceSummary[]; setup: InvoicingSetup }` (`loadInvoiceList` adds `readSettings` and `listPayers(…, { includeArchived: false })` to its `Promise.all`).
- Produces: `InvoicesSetupChecklist({ setup, onAddPayer }: { setup: InvoicingSetup; onAddPayer: () => void })` — heading "Set up invoicing", "`n` of 2 done", the business step links to `/my-work/invoices/business`, the payer step's button opens the payer sheet; done steps show a check and no action.

- [ ] **Step 1: Write the failing tests** in `tests/invoicing/setup.test.ts`:
  - `setup steps follow what is filled in`: `(null, 0)` → both not done, `doneCount 0`, `complete false`; settings with name "Morgan Vale ASL" and address "  " → business not done; name + address and 1 payer → `complete true`, `doneCount 2`.
  - `the list loader reports setup` (harness as `tests/invoicing/store.test.ts` uses): with settings and one payer row, `loadInvoiceList()` returns `setup.complete === true`.
  - `the checklist shows until both steps are done`: `InvoiceList` markup with `setup.complete false` contains `Set up invoicing` and `1 of 2 done`; with `complete true` it does not.
  - `no filter pills before the first invoice`: `InvoiceList` with no invoices has no `role="group"` filter row and contains `An invoice is built from your personal jobs`; with `setup.complete` it shows a `New invoice` link.
  - `a lapsed interpreter gets no checklist actions`: inside a lapsed `ProProvider`, no `Set up invoicing` and no `New invoice`.
  - `the builder with no payer opens the sheet in place`: `DraftBuilder` markup with `payers: []` has a button `Add a payer` and no `href="/my-work/invoices/payers"`.
- [ ] **Step 2: Run** `T tests/invoicing/setup.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `setup.ts`, the loader change, the checklist, `InvoiceList`'s new props (`setup`) and empty state, and the no-payer builder state.
- [ ] **Step 4: Run** `T tests/invoicing/setup.test.ts` and `T "tests/invoicing/*.test.ts"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoices): first-time setup checklist and clearer empty states`.

### Task 5: Live-paper builder

**Files:**
- Create: `src/lib/invoicing/draftPaper.ts`, `src/components/invoices/DraftJobPicker.tsx`, `src/components/invoices/DraftPaperPane.tsx`, `src/components/invoices/DraftTotalsBar.tsx`
- Modify: `src/lib/invoicing/load.ts` (`BuilderData` ok branch gains `settings: SettingsView | null; signoffs: Record<string, SignoffMeta>`), `src/components/invoices/DraftBuilder.tsx` (layout only), `src/components/invoices/DraftBuilderClient.tsx`, `src/components/invoices/InvoicePreview.tsx` (`compact`, `live`), `invoices/new/page.tsx`, `invoices/[id]/edit/page.tsx` (builder page container widens to `xl:max-w-[1200px]`)
- Test: `tests/invoicing/livePaper.test.ts`

**Interfaces:**
- Consumes: `PayerSheet` (Task 3), `Sheet` (Task 1), `readJobSignoffs(interpreterId)` (existing), `personalJobWhen` (existing).
- Produces: `draftPaper(payer: PayerView | null, jobs: readonly PersonalJobView[], selectedIds: readonly string[], signoffs: Readonly<Record<string, SignoffMeta>>): InvoiceDetail` — `id "draft"`, `status "draft"`, `frozen null`, `paidOn null`, `payer`, `payerId payer?.id ?? ""`, lines from `draftPreview(payer, jobs, selectedIds).lines` in its order (`id` and `personalJobId` = job id, `position` = index, times/zone/setting from the job, amounts from `LineAmounts`, `signoff: signoffs[job.id] ?? null`), totals from `draftPreview(...).totals`. Business details are not part of it: `InvoicePreview` already takes `settings`.
- Produces: `InvoicePreview({ invoice, settings, compact = false, live = false })` — `compact` draws lines with the stacked layout at every width; `live` draws sign-offs as text ("Line n: signed by {signer}, {MMM d, h:mm a}") plus `Signature pictures appear on the saved draft and the PDF.`, and no `<img>`.
- Produces: `DraftTotalsBar({ count, totalCents, canSave, saving, onPreview, onSave }: { count: number; totalCents: number; canSave: boolean; saving: boolean; onPreview: () => void; onSave: () => void })` — `xl:hidden`, `fixed` full width, `bottom-[calc(4rem+env(safe-area-inset-bottom))] md:bottom-0` (tune in Task 9 until it sits flush on the bottom nav with no overlap), text `{count} job{s} · {total}` with `aria-live="polite"`, buttons `Preview` and `Save draft` (Save hidden when Pro lapsed).
- Produces: `DraftPaperPane({ paper, settings, problem, canSave, saving, onSave })` — `hidden xl:block`, `sticky top-6`, `max-h-[calc(100vh-3rem)] overflow-y-auto` + `SCROLLBAR_CLASS`, `InvoicePreview compact live`, total and `Save draft` pinned at its foot.
- Produces: `DraftJobPicker({ payers, jobs, state, setPayer, toggle, amountOf, signoffs, onAddPayer })` — Bill to + `+ Add payer` button, job rows labelled with `personalJobWhen(job)`, a `Signed off` tag on signed jobs.
- `DraftBuilderClient` keeps a `pendingPayerId`; after `PayerSheet.onSaved(id)` it calls `router.refresh()` and, once `payers` contains `id`, `setPayer(id)` (ticks untouched).

- [ ] **Step 1: Write the failing tests** in `tests/invoicing/livePaper.test.ts`:
  - `draftPaper matches draftPreview under rounding and minimums`: payer `{ hourlyCents: 9500, minimumMinutes: 120, roundingMinutes: 15, mileageRateTenths: 700, terms: "net_30" }`; jobs of 61 min (12.5 mi counted), 150 min (6.5 mi), 30 min (0 mi); two selected → `serviceCents/mileageCents/totalCents` equal `draftPreview`'s, each line's `amountCents` equals its `LineAmounts.amountCents`, the sum of line amounts equals `totalCents`, lines in start order.
  - `draftPaper carries sign-offs and handles no payer`: a signed job's line has `signoff.signerName "Pat Lee"`; `payer null` → `lines []`, `totalCents 0`.
  - `the live paper shows sign-offs as text only`: `InvoicePreview` with `live` and a signed line → contains `signed by Pat Lee` and `Signature pictures appear on the saved draft and the PDF.`, and no `<img`; without `live` the same invoice still has `<img`.
  - `compact draws no table`: `InvoicePreview compact` markup has no `<table`.
  - `below 1280 a totals bar, from 1280 the paper`: `DraftBuilder` markup has `data-totals-bar` with class `xl:hidden` and `data-paper-pane` with `hidden xl:block`; with two jobs ticked the totals bar text contains `2 jobs · ${formatCents(draftPreview(payer, jobs, ids).totals.totalCents)}` (one job reads `1 job · …`), and buttons `Preview` and `Save draft`.
  - `rows use the card's date`: a picker row contains `personalJobWhen(job)` and no `12/04/2026`.
  - `a lapsed interpreter cannot save from the bar`: lapsed render has no `Save draft` button and no `+ Add payer`.
  - `the builder loader returns business details and sign-offs` (harness): `loadBuilder()` ok branch has `settings.businessName` and a `signoffs` record keyed by job id.
- [ ] **Step 2: Run** `T tests/invoicing/livePaper.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `draftPaper`, the loader change, `InvoicePreview` options, the three components, `DraftBuilder` as layout (`xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,520px)] xl:gap-6`, page `pb-28 xl:pb-0`), the Preview `Sheet` (size `lg`, `InvoicePreview compact live`), and the pending-payer selection in `DraftBuilderClient`. The problem or save error (`preview.problem || state.error`, e.g. a payer archived in another tab) shows as today's `role="alert"` above the totals bar and in the paper pane's foot.
- [ ] **Step 4: Run** `T tests/invoicing/livePaper.test.ts`, `T "tests/invoicing/*.test.ts"` and `T "tests/signoffs/*.test.ts"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invoices): live paper builder with a totals bar and in-place Add payer`.

### Task 6: Signature pictures that say when they are loading or failed

**Files:**
- Create: `src/components/invoices/SignoffSignature.tsx`
- Modify: `src/components/invoices/InvoicePreview.tsx` (uses it; no component defined inside another), `src/lib/signoffs/copy.ts` (`SIGNATURE_LOAD_ERROR`)
- Test: `tests/signoffs/signature.test.ts`

**Interfaces:**
- Produces: `SIGNATURE_LOAD_ERROR = "Couldn't load this signature. Refresh to try again."`; `SignoffSignature({ src, alt }: { src: string; alt: string })` — module-level client component; state `loading | loaded | error` from `onLoad`/`onError`; while loading a `--surface` placeholder at the picture's box (`h-16 max-w-[230px]`, `animate-pulse` off under reduced motion) with `data-state="loading"`; on error the message in `--sage` with `role="status"`; the `<img>` keeps the eslint comment about the private route.

- [ ] **Step 1: Write the failing tests**:
  - `a signature starts as a placeholder`: markup of `SignoffSignature` has `data-state="loading"` and the `<img` with the given `src`.
  - `the error copy`: `SIGNATURE_LOAD_ERROR` equals the spec string.
  - `the preview no longer defines a component inside a component`: `InvoicePreview.tsx` source imports `SignoffSignature` and has no `const Signature = (`.
- [ ] **Step 2: Run** `T tests/signoffs/signature.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the component and switch `InvoicePreview` to it.
- [ ] **Step 4: Run** `T tests/signoffs/signature.test.ts` and `T tests/signoffs/invoice.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `fix(signoffs): signature pictures show loading and error states and do not re-download`.

### Task 7: Sign-off sheet on the shared Sheet

**Files:**
- Create: `src/lib/signoffs/missing.ts`
- Modify: `src/components/myWork/SignoffSheet.tsx`
- Test: `tests/signoffs/sheet.test.ts`

**Interfaces:**
- Consumes: `Sheet`, `SheetPanel` (Task 1).
- Produces: `missingForSignoff(i: { signerName: string; staffConfirmed: boolean; signerSignature: string | null; interpreterSignature: string | null }): string[]` in the order `printed name`, `staff confirmation`, `signer's signature`, `interpreter's signature` (name counts when `trim().length >= 2`, as `readyToSave` does); `stillNeededText(items: string[]): string` → `""` for none, `Still needed: printed name.`, `Still needed: printed name and signer's signature.`, `Still needed: printed name, staff confirmation and interpreter's signature.`
- `SignoffSheetBody` keeps its name and props (existing tests use it) but renders `SheetPanel` (size `lg`, title "On-site sign-off", description = when, hours and setting) with `footer` = the still-needed line (`id="signoff-missing"`) + `Save sign-off` (`aria-describedby="signoff-missing"` when disabled) + `Cancel`. `canDismiss` = untouched and not saving (today's Escape rule). `SignoffSheet` uses `Sheet`.

- [ ] **Step 1: Write the failing tests** in `tests/signoffs/sheet.test.ts`:
  - `what is still missing, in order`: empty input → all four; name "Pat Lee" + staff ticked → the two signatures; all present → `[]`; name " P " counts as missing.
  - `the still-needed sentence`: the three example strings above and `""`.
  - `the sheet's footer is pinned and explains Save`: `SignoffSheetBody` markup has a `data-sheet-footer` containing `Save sign-off`, `Cancel` and `Still needed: printed name, staff confirmation, signer&#x27;s signature and interpreter&#x27;s signature.`; the Save button has `aria-describedby="signoff-missing"`.
  - `the sheet is the shared one`: `SignoffSheet.tsx` source imports from `@/components/ui/Sheet` and no longer calls `createPortal` itself.
  - Existing `tests/signoffs/ui.test.ts` and `fixes.test.ts` stay green (ids `signoff-signer-name`, `signoff-staff`, `signoff-interpreter-name`, pad labels, `shownHours`).
- [ ] **Step 2: Run** `T tests/signoffs/sheet.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `missing.ts` and move the sheet onto `Sheet`.
- [ ] **Step 4: Run** `T "tests/signoffs/*.test.ts"`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(signoffs): sign-off sheet on the shared Sheet with a pinned footer that says what is missing`.

### Task 8: Job card states and the phone action row

**Files:**
- Create: `src/components/myWork/SignoffStatus.tsx`
- Modify: `src/lib/signoffs/rules.ts` (`signoffBadge`, `READY_WINDOW_DAYS`), `src/lib/signoffs/copy.ts` (`HOURS_LOCKED_NOTE`, `removeBlockedText`), `src/components/myWork/PersonalJobRow.tsx`, `src/components/myWork/MyWorkList.tsx` (passes `nowMs`)
- Test: `tests/signoffs/cards.test.ts`

**Interfaces:**
- Produces: `READY_WINDOW_DAYS = 14`; `signoffBadge(job: { startsAt: string; endsAt: string }, s: { signed: boolean; invoicedLabel?: string; locked: boolean }, nowMs: number): "signed" | "ready" | null` — `"signed"` when signed; `"ready"` when not signed, not locked, `endsAt <= now`, `now - endsAt <= 14 days`, and `invoicedLabel` absent or `"Draft"`; else `null`.
- Produces: `HOURS_LOCKED_NOTE` (spec string); `removeBlockedText(invoicedLabel?: string): string | null` → `"Draft"` gives the draft string, `"INV-0047"` gives `On invoice INV-0047. Remove it from the invoice first.`, `undefined` gives `null`.
- Produces: `SignoffStatus({ job, signoff, invoicedLabel, onRemoved })` — the `Signed off` toggle (`aria-expanded`, `aria-controls`), the `Reveal` details ("Signed by …", `HOURS_LOCKED_NOTE`, then either `removeBlockedText` or the existing two-step Remove with `REMOVE_CONFIRM`). The remove logic moves here from the row.
- Row: `Ready for sign-off` badge beside the title when `signoffBadge` says so; a lock icon (`Lock`, `aria-hidden`, with `sr-only` "Locked") on the when line and on the break and setting chips of a signed job; actions in one `data-job-actions` row: `Get sign-off` (primary) when it shows today, then compact `Edit` and `Delete` (Delete keeps its confirm). `PersonalJobRow.tsx` ends under 250 lines.

- [ ] **Step 1: Write the failing tests** in `tests/signoffs/cards.test.ts`:
  - `signoffBadge`: ended 1 day ago → `"ready"`; ended exactly 14 days ago → `"ready"`; 14 days + 1 minute → `null`; ends in the future (in progress) → `null`; `invoicedLabel "INV-0003"` → `null`; `"Draft"` → `"ready"`; `locked true` → `null`; `signed true` (any) → `"signed"`.
  - `removeBlockedText`: the three cases.
  - `a signed card`: `PersonalJobRow` markup with a sign-off has `Signed off` with `aria-expanded="false"`, no `Remove sign-off` visible until expanded, and a `Locked` marker on the when line.
  - `a ready card keeps one action row`: a signable job ended yesterday shows `Ready for sign-off`, and `Get sign-off`, `Edit`, `Delete` all inside one `data-job-actions` element.
  - `a lapsed interpreter sees no Ready badge`: lapsed render has neither `Ready for sign-off` nor `Get sign-off`.
  - `the isolation scan still passes`: run in Step 4.
- [ ] **Step 2: Run** `T tests/signoffs/cards.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the rules, copy, `SignoffStatus` and the row changes.
- [ ] **Step 4: Run** `T "tests/signoffs/*.test.ts"` and `T "tests/myWork/*.test.ts"`, then `npm test`, `npm run lint`, `npx tsc --noEmit`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(signoffs): clear Signed off and Ready states on job cards and one action row on a phone`.

### Task 9: Browser verification on a throwaway copy

**Files:**
- Scratch only (session scratchpad, not the repo): a copy script and a check script, as in Slice J.

- [ ] **Step 1: Build the copy**: `CREATE DATABASE terpdesk_redesign_verify TEMPLATE terpdesk_shots`, apply the real `0022` and `0023`, reset the test interpreter's password inside the copy. Loopback only.
- [ ] **Step 2: Start the dev server** on port 3931 with `DATABASE_URL` to the copy, `DATABASE_SSL=disable`, dead `AWS_ENDPOINT_URL=http://127.0.0.1:9`, dummy AWS keys, `EMAIL_SILENT_MODE=true`. For the lapsed pass only: dummy `PRO_ROLLOUT_AT` (a past date), `STRIPE_PRICE_ID`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and an `interpreter_subscriptions` row in the copy whose trial has ended (nothing reaches Stripe).
- [ ] **Step 3: Run the checks at 1280 and 390** (each PASS/FAIL printed):
  1. First-time: checklist "0 of 2 done" → business details on its tab → "1 of 2" → Add payer from the checklist (sheet) → checklist gone; New invoice offered.
  2. 12-job invoice: seed 12 ended jobs; tick all; paper total (1280) and bar total (390) equal the saved draft's total and the PDF's "Total due".
  3. Add payer from the builder: ticks kept, the new payer selected, sheet closed, focus back on `+ Add payer`.
  4. Sheets: Escape and backdrop on a typed payer form and on a drawn signature do nothing; Close and Cancel close; Tab stays inside; page behind does not scroll; focus returns.
  5. Sign-off: Save is in view without scrolling at 1280×900 and 390×844; the still-needed line updates as fields are filled; save works.
  6. Job cards: Ready badge on a recent job, none on a 20-day-old job; Signed off toggle shows the lock note; Remove is replaced by the invoice note once the job is on a draft.
  7. Totals bar at 390 sits flush on the bottom nav (no overlap) and at 800 at the bottom; the last job is never hidden under it.
  8. Every in-scope scroll area (sheet body, paper pane, invoice table, sub-nav, dialog) reports `scrollbar-width: thin` in computed style.
  9. Reduced motion (`reducedMotion: "reduce"`): sheets appear without transform.
  10. Pro lapsed: no New invoice, no Add payer, no checklist, no Get sign-off, no Ready badge; Download PDF and Mark paid present.
  11. Long names (100-character payer, business and signer names) wrap without horizontal page scroll at 390.
- [ ] **Step 4: Stop the server and drop the copy**; confirm the local database list is back to `terpdesk, terpdesk_shots`; `terpdesk_demo` and production untouched.
- [ ] **Step 5: Ledger** the pass/fail lines; any FAIL that is a code bug goes back to its task with a failing test first.
