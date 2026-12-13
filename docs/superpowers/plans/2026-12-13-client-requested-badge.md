# "Client requested" Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff mark an offer or a direct assignment as "Client requested" (auto-ticked on an exact full-name match, with a hint on a unique first-name match). The interpreter sees it in the offer email and in the app.

**Architecture:** A pure rule module, `src/lib/clientRequested.ts` (matching, the default, and reading and writing `requests.data.clientRequested`). Two server writes (createOffer, bookInterpreterDirectly), one email line, one boolean on the interpreter's job data, and small UI pieces.

**Tech Stack:** Next.js 14.2, React 18, Drizzle, zod, `node:test` with `renderToStaticMarkup` and the harness `tests/availability/harness.ts`.

**Spec:** `docs/superpowers/specs/2026-12-13-client-requested-badge-design.md`

## Global Constraints

- No migration. `requests.data.clientRequested` is `Record<interpreterId, true>`.
- **Exact copy:** "Client requested", "Possible match: <name>", "The client asked for you by name.". No em dashes in new copy.
- **The email never carries** the client's name, an address or a reference.
- **Gates:** `npx tsc --noEmit`, `npm run lint` and `npm test` all green. New files under 300 lines, no `any` in new code.
- **Off limits:** production and `terpdesk_demo`.

## Review Focus

1. **The flag's scope:** an untick on a re-offer removes it, and it never touches the other interpreter's flag on a team job.
2. **The default:** a recipient picked from search who is the exact match is auto-ticked; "Kimberly" alone is never auto-ticked; switching recipient resets the tick.
3. **The email:** the line appears only for that interpreter's flag, not because someone else on the job was requested.
4. **The interpreter payload** gains only a boolean. No requested name reaches the interpreter.
5. **Auto-book and the older callers** (no `clientRequested` sent) leave the flag as it was.

---

### Task 1: The rule module

**Files:**
- Create `src/lib/clientRequested.ts`.
- Modify `src/lib/odhhVerificationParser.ts` (export `nameTokens`).
- Test: `tests/requests/clientRequested.test.ts`.

**Interfaces (Produces):**
- `CLIENT_REQUESTED_LABEL = "Client requested"`
- `CLIENT_REQUESTED_EMAIL_LINE = "The client asked for you by name."`
- `type RequestedMatch = { kind: "exact" | "possible"; id: string; name: string }`
- `matchRequestedInterpreter(roster: readonly { id: string; name: string }[], requestedName: string | null | undefined): RequestedMatch | null`
- `clientRequestedDefault(requestedName: string | null | undefined, recipientName: string | null | undefined): boolean` (`sameInterpreterName`)
- `isClientRequested(data: unknown, interpreterId: string): boolean`
- `withClientRequested(current: unknown, interpreterId: string, on: boolean): Record<string, true>`: keeps only `true` entries for other ids.

- [ ] **Step 1:** Write failing tests:
  - **exact:** "Kimberly Page" against Kimberly Page and Kim Lee;
  - **possible:** "Kimberly" against one Kimberly; and "kimberly." with punctuation;
  - **null:** "Kimberly" against two Kimberlys, "Pat" against nobody, an empty name;
  - **the default:** "Kimberly Page" against "kimberly page" is true; "Kimberly" against "Kimberly Page" is false;
  - **reading:** `isClientRequested` for its own id, another id, and junk data;
  - **writing:** `withClientRequested` adds, removes, keeps the others, and drops non-true junk.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Run. Expected: PASS. Commit `feat(requests): client-requested rules`.

### Task 2: Server writes and the offer email

**Files:**
- Modify:
  - `src/lib/validation/createOffer.ts` and `src/lib/validation/directAssign.ts` (`clientRequested: z.boolean().optional()`);
  - `src/app/actions/createOffer.ts`;
  - `src/lib/directAssignment.ts` (`DirectAssignParams.clientRequested?: boolean`);
  - `src/lib/directBookingFlow.ts` (pass it through);
  - `src/app/actions/assignInterpreterDirectly.ts`;
  - `src/lib/jobEmails.ts` (`buildOfferEmail(..., organization?, options?: { clientRequested?: boolean })`);
  - `src/app/api/offers/dispatch/route.ts`.
- Test: `tests/requests/clientRequestedServer.test.ts`.

**Interfaces (Consumes):** Task 1's `withClientRequested`, `isClientRequested` and `CLIENT_REQUESTED_EMAIL_LINE`.

- [ ] **Step 1:** Write failing tests:
  - **The email:** `buildOfferEmail(summary, a, d, null, null, { clientRequested: true })` has the line in the HTML and the text, with no em dash and no client name or reference from the fixture. Without the option there's no line.
  - **The schemas** accept `clientRequested` true, false and absent.
  - **`bookInterpreterDirectly`** with a fake `tx` that records the `requests` update: `clientRequested: true` writes the key, `false` removes an existing one, and absent leaves `data.clientRequested` as it was.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement:
  - `createOffer` adds `clientRequested: withClientRequested(...)` to its data write when the input has it.
  - `bookInterpreterDirectly` does the same.
  - The dispatch route passes `{ clientRequested: isClientRequested(request.data, body.interpreterId) }`.
- [ ] **Step 4:** Run, along with `tests/requests/removalAndOfferEmail.test.ts` and `tests/requests/offerEmailOrganization.test.ts`. Expected: PASS. Commit `feat(offers): client-requested is saved with an offer or direct assignment and named in the offer email`.

### Task 3: Staff controls

**Files:**
- Create `src/components/requests/staffing/ClientRequestedCheckbox.tsx`.
- Modify:
  - `src/components/requests/staffing/RequestedInterpreterBadge.tsx` (takes `match: RequestedMatch | null`);
  - `src/components/requests/staffing/StaffingPanel.tsx` (uses `matchRequestedInterpreter`);
  - `src/hooks/usePositionOfferForms.ts` (`OfferFormState.clientRequested: boolean | null`, where null means the default; the `requestedName` arg; `setClientRequested`; `clientRequestedFor(id)`; `send` passes it; `setRecipientFor` resets to null);
  - `staffingTypes.ts` (`PositionView.clientRequested: boolean`, `StaffingContext.requestedName: string | null`, `StaffingActions.setClientRequested`);
  - `OfferComposer.tsx`;
  - `DirectAssignPanel.tsx` (prop `requestedName`, a local choice reset on `choose`, passed to the action);
  - `OpenPosition.tsx`;
  - `src/app/(dashboard)/requests/[id]/page.tsx` (wiring only).
- Test: `tests/requests/clientRequestedUi.test.ts`.

- [ ] **Step 1:** Write failing static-markup tests:
  - **The checkbox:** `ClientRequestedCheckbox` renders a labelled checkbox "Client requested", checked or not.
  - **Possible match:** `RequestedInterpreterBadge` with `{kind:"possible"}` shows "Possible match: Kimberly Page" and a "Select Kimberly Page" button.
  - **Exact match:** no "Possible match" text.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement and wire. In the composer and the direct-assign panel, the checkbox shows once someone is picked.
- [ ] **Step 4:** Run, then tsc and lint. Expected: PASS. Commit `feat(staffing): Client requested checkbox on offers and direct assignments; possible-match hint`.

### Task 4: The interpreter app

**Files:**
- Create `src/components/interpreter/ClientRequestedBadge.tsx`.
- Modify:
  - `src/app/actions/getInterpreterOffers.ts` (`clientRequested`);
  - `src/context/InterpreterJobsContext.tsx` (`Job.clientRequested?: boolean`);
  - `src/components/interpreter/OfferTags.tsx` (prop `clientRequested`);
  - `HomeOfferCard.tsx`;
  - `jobs/UpcomingJobCard.tsx`;
  - `src/app/(interpreter)/jobs/[id]/page.tsx` (the pending `OfferTags`, and the badge in the booked header).
- Test: `tests/interpreter/clientRequestedBadge.test.ts`.

- [ ] **Step 1:** Write failing static-markup tests:
  - **The badge:** text "Client requested", a `data-client-requested` attribute, `whitespace-nowrap`, and an `aria-hidden` icon.
  - **`OfferTags`:** shows it with `clientRequested` and not without.
  - **`UpcomingJobCard`:** shows it for a booked job with `clientRequested: true` and not for one without.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement and wire.
- [ ] **Step 4:** Run, then tsc, lint and `npm test`. Expected: PASS. Commit `feat(jobs): Client requested badge on offers and bookings in the interpreter app`.

### Task 5: Browser pass (1280 and 390)

Throwaway copy `terpdesk_crb_e2e` from `terpdesk_shots`, with the requested name set on one open request. `next dev` with an isolated env and silent email. Drop the database and stop the server afterwards.

**Checks, as staff:**
- **Possible match:** "Kimberly"-style first name on the request shows "Possible match: …". Select fills the picker and the checkbox is unticked.
- **Exact match:** a full-name request auto-ticks the checkbox. Untick, then re-pick, re-ticks it.
- **Send:** sending stores the flag.

**Checks, as the interpreter:**
- **Badge:** it shows on Home's offer card, the Jobs card and the job page, at 1280 and 390, with no sideways scroll.

**The email:** rendered from the dispatch builder for the stored flag. Silent mode means nothing is sent.
