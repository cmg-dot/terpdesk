# Invoices and sign-off UI redesign (Slice I and J polish)

Date: 2026-12-10. Branch `feat/invoices-signoff-redesign` off `main` (`1a1b76a`). Requested by the owner; scope, approaches and calls confirmed
the same day. Audit screenshots (1280 and 390, throwaway local copy) informed every finding below.

## Intent

Interpreter Pro is about to go live, and invoicing (Slice I) and on-site sign-off (Slice J) are what it sells. Two moments matter equally:

- **First impression.** A new interpreter opening Invoices sees `$0.00 / $0.00`, five filters at `(0)` and "No invoices yet", with nothing
  telling them what to do first. New invoice with no payer is a dead end that sends them to another page.
- **Repeat use.** Monthly invoicing with 10 or more jobs, and fast sign-offs on a phone at the end of an assignment. Today the builder only
  shows the invoice after saving; on a phone the total and Save end up far below the job list; the sign-off Save is below the fold on both
  widths and is disabled without saying why.

Success: a new interpreter goes from nothing to a sent invoice without leaving the flow or wondering what comes next, and a returning one
builds a 12-job invoice and takes a sign-off one-handed without hunting for the button.

## Goals

1. One shared `Sheet` (side drawer on desktop, full screen on a phone) for Add payer, the sign-off, and the phone's invoice preview, with the
   same motion, focus handling and scrollbar everywhere.
2. Invoices gets a secondary sub-nav: `Invoices` | `Payers & Rates` | `Business Details`, and a two-step first-time checklist.
3. The builder shows the invoice paper live beside the job list on desktop; on a phone a sticky bar carries the total, `Preview` and `Save draft`.
4. Rate cards read as scannable pills instead of one run-on sentence.
5. The sign-off sheet keeps its footer in view and says what is still missing.
6. Job cards: a clear "Signed off" state with a locked-hours note, a "Ready for sign-off" state, and no three-row stack of big buttons at 390.
7. Every scroll area this work touches uses the house scrollbar (`SCROLLBAR_CLASS`).

## Non-goals

- No database, schema or migration change of any kind. Every screen uses data the loaders already read (a loader may return more of it).
- No change to invoice math, numbering, locking, sending, PDF layout or the sign-off rules (who may sign, hours lock, frozen copies).
- The page's own scrollbar stays the browser's (the interpreter layout chooses that on purpose).
- No new dependency. No change to the printed invoice or PDF.

## Anti-goals (a failure even if it works)

- The live paper disagreeing with the saved draft or the PDF by a cent.
- A drawer or sheet that loses what was typed or drawn because of a stray Escape, a tap outside, a resize or a failed save.
- Hiding the Pro-lapsed state: a lapsed interpreter must still read, download and mark paid, and must never see a button that only fails.
- Motion that ignores `prefers-reduced-motion`.

## Constraints

- Next.js 14 App Router, TypeScript strict, Tailwind with the CSS tokens (`--forest`, `--ink`, `--sage`, `--surface`, `--canvas`,
  `--banner-edge`, `--tint`, `--tint-ink`); no hex in components. Files stay under about 250 lines (`architecture.md`).
- Framer Motion 13 (already used by My work's edit panel and the sign-in mascot); `useReducedMotion` for the reduced path.
- `SCROLLBAR_CLASS` from `src/components/ui/popoverStyles.ts` is the house scrollbar.
- Touch targets stay at least 44 px on a phone (`min-h-11`), as the rest of the interpreter workspace does.
- Pro gating: every new action respects `useProLocked()`; the server already refuses, the UI must not offer.
- Agency isolation: nothing here may be imported by agency code (the existing isolation scans must stay green).

## Approaches (decided)

1. **Sub-tabs: real addresses under one shared layout (picked).** `/my-work/invoices`, `/my-work/invoices/payers` (unchanged, so old links
   work) and a new `/my-work/invoices/business`, in a route group `invoices/(tabs)/` whose `layout.tsx` draws the header and the sub-nav. The
   sub-nav is links with `aria-current="page"`, not a tab widget, because each is a page. Rejected: one page with client tabs (`?tab=`), which
   loads every tab's data up front and repeats the My work tab pattern.
2. **Live paper: one paper component (picked).** A pure converter (`draftPaper`) turns the builder's draft calculation into the shape
   `InvoicePreview` already draws, so the builder, the draft page and the print come from one drawing. Rejected: a separate lighter summary,
   which would drift from the real invoice.
3. **Secondary "Remove sign-off": the badge is a disclosure (picked).** Tapping "Signed off" reveals who signed, when, a "Hours locked" note
   and a quiet "Remove sign-off" that keeps its two-step confirm, using the existing `Reveal` animation. Rejected: a "⋯" menu, which needs a
   new action-menu primitive (`DropdownMenu` is a value picker, not an action menu) for one action.

## Decisions

### Shared Sheet (`src/components/ui/Sheet.tsx`, `src/hooks/useModalLock.ts`)

- Rendered through a portal into `document.body` (a transformed ancestor would otherwise confine `position: fixed`, the Slice J lesson).
- From the `sm` breakpoint (640 px) a right-side drawer, `max-w` chosen per use (about 480 px for Add payer, 640 px for the sign-off and the
  preview); below it, full screen. Backdrop on desktop only.
- Motion: slide in from the right on desktop, up from the bottom on a phone, about 200 ms ease-out; with reduced motion, no movement (an
  opacity change at most). Exit animates the same way through `AnimatePresence`.
- Structure: a header (title, optional description, close button), a body that scrolls (`overflow-y-auto`, `SCROLLBAR_CLASS`,
  `[scrollbar-gutter:stable]` so a scrollbar appearing does not reflow a signature pad), and an optional footer that stays pinned.
- Behaviour: `role="dialog"`, `aria-modal`, labelled by its title; focus moves to the title on open and returns to the element that opened it
  on close; Tab and Shift+Tab stay inside; the page behind does not scroll (and the scroll position is restored).
- Closing is the caller's decision: the Sheet asks `canDismiss()` before Escape or a backdrop click closes it. The sign-off sheet and Add payer
  answer "no" once anything has been typed or drawn; the close button and Cancel always work.
- `ui/dialog.tsx` gains `SCROLLBAR_CLASS` on its scroll area. This is app-wide (agency dialogs too) and intended.

### Navigation

- `MyWorkTabs`: the Invoices link leaves the `role="tablist"` (it is a link to another page) and sits after it, styled to match but marked
  as a link.
- `invoices/(tabs)/layout.tsx`: page title "Invoices", the one-line privacy note, and `InvoicesSubNav` (underline style: the active link has
  a 2 px `--forest` underline and `--ink` text, others `--sage`; a thin `--banner-edge` rule under the row; horizontally scrollable with the
  house scrollbar if it ever overflows at 390).
- The bare underlined "All invoices" link goes. New invoice, Edit draft and an invoice's page show a compact "‹ Invoices" back link styled as
  a quiet button.

### First-time setup

- `lib/invoicing/setup.ts` (pure): from the settings and payer count the loaders already read, returns the two steps — "Add your business
  details" (done when business name and address are set, the same rule Mark sent uses) and "Add a payer and its rate" (done when there is at
  least one active payer) — and whether setup is complete.
- `InvoicesSetupChecklist` shows at the top of the Invoices tab until both steps are done; nothing is stored. Each step links to its tab
  (business details) or opens the Add payer sheet. With Pro lapsed it is not shown (the Pro notice is).
- Empty states: the Invoices tab with no invoices says what an invoice is built from and offers New invoice (when setup is done) or points
  at the checklist; filter pills are hidden while there are no invoices at all.
- New invoice with no payer opens the same Add payer sheet in place instead of sending the person away.

### Payers & Rates, and Business Details

- `PayersPageClient` keeps only the payers; business details move to their own tab page, unchanged in behaviour (including the starting
  number rule).
- `RateCardPills`: one pill each for hourly rate, minimum ("2 h minimum" / "No minimum"), rounding ("Billed to the minute" / "Rounds up to
  15 min"), mileage ("$0.70 / mi" / "No mileage") and terms ("Net 30"). Payer name on top; Edit, Archive and Delete stay as today with their
  two-step confirms.
- Add and edit a payer happen in the Add payer sheet on this tab too, so there is one form surface.

### Builder

- `lib/invoicing/draftPaper.ts` (pure): `draftPaper(payer, settings, jobs, selectedIds)` returns the `InvoiceDetail`-shaped value
  `InvoicePreview` draws for a draft (lines with billed minutes, miles and amounts; service, mileage and total cents). Its totals are the ones
  `draftPreview` computes, which are the server's.
- Desktop (`lg`, 1024 px and up): two columns. Left, `DraftJobPicker` (Bill to, + Add payer, the job list). Right, `DraftPaperPane`: the live
  paper in a sticky column (`top` offset under the header) that scrolls on its own with the house scrollbar, with the total and `Save draft`
  pinned at its foot. Between 640 and 1024 the paper sits under the list.
- Phone: `DraftMobileBar`, fixed at the bottom above the interpreter bottom navigation, with "n jobs · $total", `Preview` (opens the paper in
  the Sheet) and `Save draft`. The page gets bottom padding so the last job is never under the bar.
- `loadBuilder` also returns the business details (for the paper's From block).
- Job rows use the card date style ("Fri, Dec 4 · 9:00 AM to 11:00 AM"). The printed invoice and PDF keep `MM/DD/YYYY`.
- `AddPayerSheet`: `PayerForm` inside the Sheet. On save the builder refreshes its payer list and selects the new payer; ticked jobs stay
  ticked.

### Sign-off sheet

- `SignoffSheet` moves onto `Sheet`. Header: "On-site sign-off", the date and time, hours worked, setting. Footer, always visible: the
  "still needed" line and `Save sign-off` / `Cancel`.
- `lib/signoffs/missing.ts` (pure): from the four inputs returns what is missing in order ("Printed name", "Staff confirmation",
  "Signer's signature", "Interpreter's signature") and a sentence ("Still needed: printed name and signer's signature."). Empty when ready.
- Unchanged: both pads on one scrolling screen, a failed save keeps both drawings, Escape never discards a drawing, the hours shown are the
  hours sent (`shownHours`), the pad re-fit rule.

### Job cards (`PersonalJobRow`)

- States, beside the title: "Upcoming" (as today), "Ready for sign-off" (neutral tint, when `signable` and not signed and not on a sent
  invoice), "Signed off" (emerald, with a check icon; a button that toggles details), and the invoiced badge as today.
- Signed-off details (via `Reveal`): "Signed by Pat Lee, Dec 9, 8:06 AM", "Hours locked: date, times, break and setting can't be changed
  while signed", and a quiet "Remove sign-off" with its existing two-step confirm. A small lock icon sits on the time and break chips of a
  signed job.
- Phone layout: one action row. "Get sign-off" is the primary button when the job is ready; Edit and Delete become compact secondary
  buttons on the same row (Delete keeps its confirm). Desktop keeps actions at the right of the card.

### Signature pictures (`components/invoices/SignatureImage.tsx`)

- The audit's "blank signature on a phone" was a picture still loading (both routes answer 200 with a PNG; both render once loaded). The fix
  is the experience: a soft placeholder at the signature's size while it loads, "Couldn't load this signature. Refresh to try again." on
  error, and a component defined at module level so a re-render does not remount it and download it again.

## Edge cases

- Many jobs (up to the 100-line limit): the picker scrolls with the page; the paper column and the phone bar stay put.
- A payer archived in another tab while the builder is open: the server refuses at save as today; the error shows in the footer.
- Long payer, business or signer names wrap (`break-words`), never overflow the paper or a pill.
- Pro lapsed: no New invoice, no Add payer sheet, no checklist, no Get sign-off; Download PDF, Mark paid, Undo paid and reading stay.
- Not ready / not linked (missing tables or profile): the existing notices, now inside the tab layout.
- Rotating a phone with the sign-off sheet open: the pad re-fit rule is unchanged (clears with its notice on a real size change).

## Keyboard and screen readers

- Sub-nav: links in tab order, `aria-current="page"` on the active one.
- Sheets: focus to the title on open, trapped inside, returned to the trigger on close; Escape closes only an untouched sheet.
- Job checkboxes keep their native semantics; the live total is announced politely (`aria-live="polite"` on the total only).
- The "Signed off" toggle is a button with `aria-expanded` and `aria-controls`.
- The "still needed" line is linked to the disabled Save with `aria-describedby`.

## Verification

- Pure pieces test first: `setup`, `draftPaper` (totals equal `draftPreview`, lines in order, a draft with no settings), `missing`, the Sheet's
  dismiss rule; markup tests for the sub-nav, pills, badges and Sheet roles.
- Headless Chrome on a throwaway copy of `terpdesk_shots` with 0022 and 0023 (dropped afterwards; `terpdesk_demo` and production untouched),
  at 1280 and 390: first-time setup from nothing to a sent invoice; a 12-job invoice (paper total equals the saved draft and the PDF); Add
  payer from the builder selecting the new payer with ticks kept; keyboard-only sign-off; Escape on a drawn sheet does nothing; reduced
  motion; the Pro-lapsed view; every scroll area in scope computed with the house scrollbar styles.
- Full suite, lint, type check and build; one whole-branch review and one fix pass; stop before merging.

## Left to the builder

- Exact spacing, icon choices (lucide, already installed) and copy polish within the rules above.
- How `Sheet` composes internally (one component with slots or a few small exports), as long as the behaviour above holds.
- Whether the phone bar and the desktop paper foot share one totals component.
