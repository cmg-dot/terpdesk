# Join-code preview and pending requests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/agencies`, a typed join code can be checked first (agency name and a privacy line), and a requests card near the top shows "Waiting for approval" and "Declined", with the removed-interpreter bug fixed.

**Architecture:** The code lookup and its per-login wrong-try limit move out of `agencyConnections.ts` into one plain server module, `src/lib/joinCodeResolve.ts`, used by both the existing send action and a new `previewAgencyConnection` action, so the preview can never be a cheaper way to guess a code. The page splits into small components driven by one hook and one pure row-builder.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Drizzle, node test runner with the fake-db harness `tests/availability/harness.ts`, `renderToStaticMarkup` for components, playwright-core at `scratchpad/pw3` for the browser check.

**Spec:** `docs/superpowers/specs/2026-12-04-join-code-preview-design.md`

## Global Constraints

- No migration, no new table, no change to `/signup/interpreter`, no change to `isTravelTimeEligible`.
- The preview counts a wrong code through the same `join_code_failed` audit rows and the same limit (`MAX_WRONG_CODES` 5 in `WRONG_CODE_WINDOW_MS` 15 minutes) as sending. The code is never logged, audited or put in a URL.
- Agency name: `DEFAULT_AGENCY_NAME` for `DEFAULT_AGENCY_ID`, else "this agency". The preview returns the agency name and the caller's own status with it, nothing else.
- Privacy line, exactly: `Your personal jobs, expenses, CEUs and glossary stay private and are never shared with the agency.`
- Status labels, exactly: `Waiting for approval`, `Declined`. `approved` and `revoked` never appear in the requests card.
- No em-dashes in new interpreter-facing copy. Files at most about 300 lines, no `any`. Existing messages in `agencyConnections.ts` keep their exact text (`tests/signup/joinCodes.test.ts` pins them).
- Commit messages end with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

## Review Focus

- Preview of a wrong code at the lock threshold: the sixth try in 15 minutes answers the lock message and does not write another audit row beyond what sending would write. Pinned in Task 1.
- A code revoked or expired between preview and send: send refuses with the normal invalid message and creates nothing. Pinned in Task 1.
- Typing after a preview: the preview disappears and "Send request" is not available until the new code is checked. Pinned in Task 3.
- A connection list that holds only `revoked`/`approved` rows: the requests card is not drawn at all. Pinned in Task 2.
- A signed-out or non-interpreter caller of the preview: refused like sending, nothing read. Pinned in Task 1.

---

### Task 1: Shared code lookup and `previewAgencyConnection`

**Files:**
- Create: `src/lib/joinCodeResolve.ts`
- Create: `src/app/actions/agencyPreview.ts`
- Modify: `src/app/actions/agencyConnections.ts` (use the shared resolver; behaviour and messages unchanged)
- Test: `tests/signup/codePreview.test.ts`

**Interfaces:**
- Produces, in `joinCodeResolve.ts` (plain module, not `"use server"`): `INVALID_CODE`, `LOCKED` (the exact existing strings); `resolveJoinCode(codeInput: unknown, userId: string, userEmail: string | null): Promise<{ agencyId: string } | { error: string }>` (the current `resolveCode` body, moved unchanged, including the "look up even when it cannot be a code" rule); `agencyNameOf(agencyId: string): string`.
- Produces, in `agencyPreview.ts` (`"use server"`): `type PreviewStatus = "new" | ConnectionStatus`; `type PreviewResult = { success: true; agencyName: string; status: PreviewStatus } | { success: false; error: string }`; `previewAgencyConnection(codeInput: string): Promise<PreviewResult>`.
- Consumes: `requireInterpreter` (`src/lib/auth/guards`), `isMissingTable`, `logError`, `DEFAULT_AGENCY_ID`, `DEFAULT_AGENCY_NAME`.

- [ ] **Step 1: Write the failing tests** in `tests/signup/codePreview.test.ts`, in the style of `tests/signup/joinCodes.test.ts` (same harness, `agency`/`interpreter` session helpers, `state.rows`, `state.inserted`). Cases, each with a name that states the behaviour:
  - a valid code returns `{ success: true, agencyName: "ASL Professionals", status: "new" }` and writes no `agency_interpreters` row and no audit row;
  - the status is `pending`, `approved`, `rejected` or `revoked` when that connection row exists (one assertion per status), and the result never contains an agency id or a roster count;
  - lower case, spaced and unhyphenated typing resolve the same agency;
  - a wrong code returns exactly `That code is not valid. Ask the agency for a current one.` and writes one `join_code_failed` audit row whose details do not contain the code;
  - with five `join_code_failed` rows for this login inside 15 minutes, the preview answers `Too many wrong codes. Wait 15 minutes and try again.` even for a valid code, and writes no further audit row;
  - a missing `agency_join_codes` table answers `Joining with a code is not available yet. Please check back soon.` and writes no audit row;
  - a signed-out caller and an agency-role caller get `{ success: false }` with `Verify your email before connecting with an agency.` and nothing is read from `agency_join_codes`;
  - preview then revoke the code (set `revokedAt`) then `requestAgencyConnection` with the same code: the invalid message, no `agency_interpreters` insert.
- [ ] **Step 2: Run to verify they fail.** `node --import ./tests/setup/noRealMail.mjs --import tsx --experimental-test-module-mocks --test tests/signup/codePreview.test.ts` Expected: FAIL (module `agencyPreview` not found).
- [ ] **Step 3: Move `resolveCode`, its two messages and `agencyNameOf` into `src/lib/joinCodeResolve.ts`** and have `agencyConnections.ts` import `resolveJoinCode`, `INVALID_CODE`, `LOCKED` from it (delete its local copies). Run `tests/signup/joinCodes.test.ts` and `customJoinCode.test.ts`: Expected PASS unchanged (proves the move changed nothing).
- [ ] **Step 4: Implement `previewAgencyConnection`** in `src/app/actions/agencyPreview.ts`: the same guard-and-message pattern as `requestAgencyConnection` (`requireInterpreter` in a try, the "Verify your email..." message on failure); `resolveJoinCode`; one select of `agencyInterpreters.status` for (agencyId, interpreterId); return `status: row?.status ?? "new"`; `isMissingTable` answers `NOT_READY`, any other error logs via `logError("previewAgencyConnection", err)` and answers `Could not check that code. Please try again.`. It writes nothing but the wrong-try audit row that `resolveJoinCode` already writes.
- [ ] **Step 5: Run the new file and the whole `tests/signup` folder.** Expected: PASS.
- [ ] **Step 6: Commit.** `git add src/lib/joinCodeResolve.ts src/app/actions/agencyPreview.ts src/app/actions/agencyConnections.ts tests/signup/codePreview.test.ts` then `git commit -m "feat(agencies): check a join code before sending a request"`.

### Task 2: Requests rows and `PendingRequestsCard` (fixes the revoked bug)

**Files:**
- Create: `src/lib/connectionRequests.ts`
- Create: `src/components/agencies/PendingRequestsCard.tsx`
- Test: `tests/signup/pendingRequests.test.ts`

**Interfaces:**
- Consumes: `MyConnection` (`src/app/actions/agencyConnections`).
- Produces: `type RequestRow = { id: string; agencyId: string; label: "Waiting for approval" | "Declined" }`; `requestRows(connections: MyConnection[]): RequestRow[]` (pending then declined, input order kept within each; approved and revoked dropped); `PendingRequestsCard({ rows, agencyName }: { rows: RequestRow[]; agencyName: (agencyId: string) => string })` returns `null` for no rows.

- [ ] **Step 1: Write the failing tests.** `requestRows`: pending maps to `Waiting for approval`; rejected maps to `Declined`; **a `revoked` connection yields no row** (the bug); approved yields none; an empty list yields none. `PendingRequestsCard` with `renderToStaticMarkup`: heading `Pending requests`; one row shows the agency name and its label; an empty `rows` renders the empty string; the markup contains no `Pending</` bare label and no em-dash.
- [ ] **Step 2: Run to verify they fail.** Expected: FAIL (modules not found).
- [ ] **Step 3: Implement** `requestRows` and the card (same card chrome classes as the page's current cards; heading `Pending requests`; each row: agency name and a pill, grey for `Waiting for approval`, red-tinted for `Declined`, copying the current pill classes from `agencies/page.tsx`).
- [ ] **Step 4: Run the file.** Expected: PASS.
- [ ] **Step 5: Commit.** `git commit -m "feat(agencies): a pending requests card; a removed interpreter no longer shows as pending"` (add both new files and the test).

### Task 3: `ConnectWithAgencyCard`, its hook, and the page

**Files:**
- Create: `src/hooks/useJoinCodePreview.ts`
- Create: `src/components/agencies/ConnectWithAgencyCard.tsx`
- Modify: `src/app/(interpreter)/agencies/page.tsx` (cards in this order: header, `PendingRequestsCard`, `ConnectWithAgencyCard`, Connected, Share my availability, auto-book; the old "Requests you have sent" card is deleted)
- Test: `tests/signup/connectCard.test.ts`

**Interfaces:**
- Consumes: `previewAgencyConnection`/`PreviewResult` (Task 1), `requestRows`/`PendingRequestsCard` (Task 2), `requestToJoinAgency` from `useGlobalState`.
- Produces: `useJoinCodePreview({ send, onSent }: { send: (code: string) => Promise<{ error?: string; success?: boolean }>; onSent: () => void })` returning `{ code, setCode, checking, preview, error, sent, check(), sendRequest() }` where `preview` is `{ agencyName: string; status: PreviewStatus } | null`; `setCode` always clears `preview`, `error` and `sent`; `check()` and `sendRequest()` ignore a blank code. `ConnectWithAgencyCard` takes the hook's return value as props (`state`) so it renders purely.

- [ ] **Step 1: Write the failing tests.** Hook logic (pure reducer-level or `renderToStaticMarkup` of the card with a given `state`): with `preview: null` the card shows the input, a `Check code` button and **no** `Send request` button; with `preview = { agencyName: "ASL Professionals", status: "new" }` it shows the agency name, the exact privacy line and a `Send request` button; for `revoked` it shows the removed-earlier sentence and a `Send request` button; for `pending`, `approved` and `rejected` it shows the matching sentence from the spec and **no** `Send request` button; with `error` set it shows it in a `role="alert"` paragraph; `Check code` is disabled when the code is blank. A source-scan test asserts the page no longer contains `Requests you have sent` and that `PendingRequestsCard` appears before `ConnectWithAgencyCard` in the page source. A hook test (call `setCode` after a preview in a small driver, or assert on the exported reducer) proves editing the code clears the preview.
- [ ] **Step 2: Run to verify they fail.** Expected: FAIL.
- [ ] **Step 3: Implement the hook, the card and the page.** After a successful send the hook clears the code, shows `Request sent. The agency will review it.`, and calls `onSent` (the page reloads `getMyConnections`, so the new request appears in the requests card above). The page builds `rows` with `requestRows(connections)`; its agency-name lookup falls back to `Unknown Agency` as today.
- [ ] **Step 4: Run `tests/signup`, then `npx tsc --noEmit` and `npm run lint`.** Expected: PASS, no errors.
- [ ] **Step 5: Commit.** `git commit -m "feat(agencies): check a join code, see the agency and what stays private, then send"`.

### Task 4: Security note, whole-suite run and browser check

**Files:**
- Modify: `security.md` (one sentence in the join-code exception of section 3: the preview counts against the same per-login limit and returns only the agency name and the caller's own status)
- Test: the full suite

- [ ] **Step 1: Edit `security.md`** as above.
- [ ] **Step 2: Run the full suite** (`npm test`) and `npx tsc --noEmit`. Expected: all pass (1216 plus the new tests).
- [ ] **Step 3: Browser check on `terpdesk_demo` only** with the dev server pointed at the demo database, at 1280px and 390px: sign in as a demo interpreter; type a wrong code (alert shown, preview absent); type the demo agency's code (name and privacy line shown, `Send request` present); edit one character (preview gone); check again and send (request appears in the top card as `Waiting for approval`); revoke that connection in the demo database and reload (no card); check the same code again (revoked sentence, send available). Take one screenshot per width. No production access.
- [ ] **Step 4: Commit** `git commit -m "docs(security): the join-code preview shares the wrong-try limit"`.
