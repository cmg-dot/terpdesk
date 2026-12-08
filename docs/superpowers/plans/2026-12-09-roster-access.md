# Roster Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let agency staff move a roster interpreter to a new email (two-step consent for registered interpreters), edit the non-state hourly rate inline on the roster, and invite a newly added interpreter to the portal by email.

**Architecture:** Server actions guarded by `requireRole("agency")` and scoped to `DEFAULT_AGENCY_ID`'s approved roster, as the existing roster actions are. Email-change tokens are prefixed rows in `verification_tokens` (the password-reset pattern); invitations are `interpreter_signups` rows that the existing confirm page and `completeSignup` already turn into a login linked to the shadow profile. No migration.

**Tech Stack:** Next.js 14 App Router, TypeScript strict, Drizzle (Postgres), NextAuth credentials, zod, node test runner with the fake-database harness (`tests/availability/harness.ts`), `playwright-core` + installed Chrome for the browser pass.

**Spec:** `docs/superpowers/specs/2026-12-09-roster-access-design.md`

## Global Constraints

- No migration, no new dependency, no `any`, files at most about 300 lines (split a component before it passes that).
- Every new server action: `requireRole("agency")` first (or a token for the two public email-change actions), zod-validated input, roster scoping through an approved `agency_interpreters` row for `DEFAULT_AGENCY_ID`, never by id alone (security.md).
- Audit log details carry ids only: never an email address, never a rate's owner name.
- Account mail goes through a deliver function that logs the link and sends nothing when `NODE_ENV !== "production"` (the `src/lib/signup/emails.ts` convention), with `purpose: "account"` in production.
- Copy: plain words, short sentences, no em dash, no "instant". UI strings in the component or a small constants object, no lorem.
- Never connect to `terpdesk_demo` or production. The browser pass uses a throwaway local database copied from `terpdesk_shots`.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Stop before merging; merge and push only on the owner's go-ahead.

## Review Focus

1. A mistyped invite: the agency fixes a shadow profile's email after inviting; the link at the old address must stop working, or `completeSignup` would create a fresh, unlinked account for whoever owns the typo address (Task 2 adds the cleanup and its test).
2. A token from one hop used on the other page (an approve link pasted into the confirm page) must be refused; stage is part of the identifier and of every lookup (Task 3).
3. The new address becoming taken between request and confirm (someone signs up with it) must abort the confirm with nothing written, including the race the unique index catches (`23505`) (Task 4).
4. Case: `Jordan@Agency.org` vs `jordan@agency.org` is the same address everywhere: "already their email", "in use", and the token identifier are all lower-cased (Tasks 3 and 4).
5. Inline rate edit while the interpreter page's rates card is open elsewhere: the roster save must never write `state_rate` or `king_county_rate` (Task 1).

---

### Task 1: Non-state rate on the roster

**Files:**
- Modify: `src/lib/validation/interpreterRates.ts`, `src/app/actions/interpreterRates.ts`, `src/lib/roster.ts`, `src/app/(dashboard)/interpreters/page.tsx`, `src/components/interpreters/RosterTab.tsx`
- Create: `src/components/interpreters/NonStateRateField.tsx`
- Test: `tests/interpreter/nonStateRate.test.ts`

**Interfaces:**
- Produces: `updateNonStateRateSchema` (zod: `{ interpreterId: uuid, nonStateRate: rate }`, reusing the module's `rate`); `updateNonStateRate(input: { interpreterId: string; nonStateRate: string }): Promise<{ success: true; nonStateRate: string } | { success: false; error: string; fieldError?: string }>`; `RosterProfileTags.nonStateRate: string` ("" when unset) and `getRosterNonStateRates(agencyId: string): Promise<Map<string, string>>`; `RosterItem.nonStateRate?: string`; `NonStateRateField({ interpreterId, name, initial }: { interpreterId: string; name: string; initial: string })`.

- [ ] **Step 1: Write the failing tests** (harness: `install`, `reset`, `state`, `agency()`):
  - non-agency session → `{ success: false, error: NOT_ALLOWED_MESSAGE }`, no select of `interpreter_profiles`.
  - `nonStateRate: "55.555"` → `fieldError: "Enter an amount like 55 or 55.50."`, nothing written.
  - no approved roster row (`state.rows.agency_interpreters = []`) → `error: "That interpreter isn't on your roster."`, nothing written.
  - existing profile row: exactly one update of `interpreter_profiles` whose `set` keys are `["nonStateRate"]` and value `"55.50"` for input `"55.5"`; `""` stores `null`.
  - no profile row: one insert whose keys are `id`, `interpreterId`, `nonStateRate` only (no `stateRate`, no `kingCountyRate`).
  - audit `interpreter_rates_updated` with details `interpreterId=<id>; nonStateRate=55.50`; result `{ success: true, nonStateRate: "55.50" }`.
  - `NonStateRateField` rendered with `renderToStaticMarkup`: `initial "55.00"` shows `$55.00/hr`; `""` shows `Not set`; the edit button's `aria-label` is `Edit non-state rate for <name>`.
  - source check: `getRosterNonStateRates` is imported only by files under `src/app/(dashboard)/` (agency-only).
- [ ] **Step 2: Run** `node --import tsx --experimental-test-module-mocks --test tests/interpreter/nonStateRate.test.ts`. Expected: FAIL (no `updateNonStateRate`).
- [ ] **Step 3: Implement.** `updateNonStateRate` mirrors `updateInterpreterRates` (same guard, roster check, `ensureAvailabilityTables`, newest-profile-row update, audit, `revalidatePath("/interpreters")` and the interpreter page) but sets only `nonStateRate`. `getRosterProfileTags` also selects `non_state_rate`; `getRosterNonStateRates` maps it like `getRosterCertifications`. The page adds `nonStateRate: rates.get(row.id) ?? ""` to each row (a fifth `quietly` read). `NonStateRateField` (client): text with a pencil button; editing shows a decimal input (`inputMode="decimal"`, label "Non-state hourly rate"), Save and Cancel (Enter saves, Escape cancels), the field error under it; on success shows the saved value. `RosterTab` renders it under the credentials line.
- [ ] **Step 4: Run** the test file, then `npx tsc --noEmit`. Expected: PASS, no errors.
- [ ] **Step 5: Commit** `feat(roster): non-state hourly rate on each roster card, saved on its own`.

### Task 2: Invitations when a single interpreter is added, and Resend invite

**Files:**
- Modify: `src/lib/signup/emails.ts`, `src/app/actions/addExternalInterpreter.ts`, `src/app/actions/updateInterpreterDetails.ts`, `src/components/interpreters/AddExternalInterpreterModal.tsx`, `src/app/(dashboard)/interpreters/InterpretersPageClient.tsx`, `src/components/interpreters/RosterTab.tsx`
- Create: `src/lib/rosterInvite.ts`, `src/app/actions/rosterInvite.ts`
- Test: `tests/signup/rosterInvite.test.ts`, additions to `tests/signup/request.test.ts` (email builder) and a new `tests/interpreter/addExternal.test.ts`

**Interfaces:**
- Consumes: `SignupMailer`, `signupMailer`, `canSendAccountEmail`, `buildSignupEmail` (emails.ts); `hashToken` (`@/lib/timesheetToken`); `DEFAULT_AGENCY_NAME`.
- Produces: `SignupEmailSpec` gains `{ kind: "invite"; link: string; agencyName: string }` and `SignupMailer.invite(to: string, link: string, agencyName: string): Promise<void>`; in `rosterInvite.ts`: `INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000`, `INVITE_IP_HASH` (sha256 hex of `"agency-invite"`), `inviteThrottle(recent: number, today: number): "ok" | "cooldown" | "daily"` (cooldown when recent ≥ 1 in 2 minutes, daily when today ≥ 5), `sendRosterInvite(interpreterId: string, actor: { id: string; email: string | null }, deps: { now: Date; mailer: SignupMailer }): Promise<{ success: true; message: string } | { success: false; error: string }>`; action `resendRosterInvite(interpreterId: string)` with the same result type; `AddExternalInterpreterResponse.inviteMessage?: string`.

- [ ] **Step 1: Write the failing tests.**
  - `buildSignupEmail({ kind: "invite", link, agencyName: "Evergreen Interpreting" })`: subject `You're invited to terpDESK`; first line `Evergreen Interpreting added you to its interpreter roster on terpDESK.`; button `Accept and set password` pointing at the link; footer says `7 days`; no em dash.
  - `inviteThrottle`: `(0,0)` ok, `(1,1)` cooldown, `(0,5)` daily.
  - `sendRosterInvite` with a shadow on the roster (`userId: null`, `email: "Sam@Example.com"`, `phone: null`) and no login: deletes `interpreter_signups` rows for `sam@example.com`, then inserts one row with `email "sam@example.com"`, `phone ""`, `tokenHash` = sha256 of the token in the mailed link, `expiresAt` = now + 7 days, `ipHash` = `INVITE_IP_HASH`; `mailer.invite` called once with `/signup/interpreter/confirm?token=` and `DEFAULT_AGENCY_NAME`; audit `roster_invite_sent`, details `interpreterId=<id>`; result `{ success: true, message: "Invitation sent to sam@example.com." }`.
  - a login exists for that address: `mailer.haveAccount` called, no `interpreter_signups` insert, the same success message (nothing reveals the account).
  - registered profile → `"They already have portal access."`; placeholder email → `"Add their email address first."`; not on roster → `"That interpreter isn't on your roster."`; `state.counts.audit_logs = 1` → `"An invitation was just sent. Try again in a couple of minutes."`; mailer throws → `"We could not send the invitation. Try again."` and no audit row. None of these call the mailer except the last.
  - `addExternalInterpreter` success returns `inviteMessage` from `sendRosterInvite` (mock it via `mock.method` on the module's mailer or by stubbing the import as `tests/signup/claim.test.ts` does); an address that already has a profile not on the roster gets exactly `"We can't add that address. If they already use terpDESK, ask them to join with your join code."`.
  - `updateInterpreterDetails` changing a shadow email from `old@example.com` to `new@example.com` deletes `interpreter_signups` rows for `old@example.com` (Review Focus 1).
  - `resendRosterInvite`: non-agency → not allowed; a non-uuid → `"Invalid request."`.
- [ ] **Step 2: Run** the three test files. Expected: FAIL.
- [ ] **Step 3: Implement.** `emails.ts`: the `invite` content and mailer method; `deliver` logs the link for `invite` as it does for `link`. `rosterInvite.ts` (SERVER ONLY): roster-scoped read of `{ id, name, email, phone, userId }`, the refusals above in that order, `canSendAccountEmail()` (else `"Invitations can't be sent right now."`), two audit counts (`select({ total: count() })`, action `roster_invite_sent`, details exactly `interpreterId=<id>`, last 2 minutes and last 24 hours) into `inviteThrottle`, then the login check (`lower(users.email)`), then either `haveAccount` or delete-earlier-rows + insert + `invite` (link `${getBaseUrl()}/signup/interpreter/confirm?token=<raw>`); name trimmed to 100, phone to 20. `isMissingTable` → `"Invitations aren't available yet."`. `addExternalInterpreter`: the neutral refusal text, and after the roster row `sendRosterInvite(..., { now: new Date(), mailer: signupMailer })`, its message or error as `inviteMessage` (a failed invite never undoes the add). `updateInterpreterDetails`: inside its transaction, when the email changes, delete `interpreter_signups` rows for the old address. Modal: one line under the form, "We'll email them an invitation to set a password."; the page toast becomes `Added <name>. <inviteMessage>`. `RosterTab`: for a shadow profile with a real email, a `Resend invite` button (`aria-label` `Resend invite to <name>`) calling a new `onResendInvite(id)` prop; the page calls `resendRosterInvite` and toasts the message or error, with the button disabled while it runs.
- [ ] **Step 4: Run** the test files, then `node --import tsx --experimental-test-module-mocks --test "tests/signup/*.test.ts"` (the existing sign-up tests must still pass) and `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(roster): invite a newly added interpreter by email, and resend from the roster`.

### Task 3: Email-change tokens

**Files:**
- Create: `src/lib/emailChange.ts`
- Test: `tests/signup/emailChangeTokens.test.ts`

**Interfaces:**
- Produces (SERVER ONLY): `type EmailChangeStage = "approve" | "confirm"`; `EMAIL_CHANGE_TTL_MS: Record<EmailChangeStage, number>` (`approve` 72 hours, `confirm` 24 hours); `emailChangeIdentifier(stage, userId: string, newEmail: string): string` → `email-change-<stage>:<userId>:<newEmail lower-cased>`; `parseEmailChangeIdentifier(identifier: string): { stage: EmailChangeStage; userId: string; newEmail: string } | null`; `issueEmailChangeToken(stage, userId, newEmail): Promise<string>` (raw token; deletes every `email-change-%:<userId>:%` row first); `readEmailChangeLink(stage, token: string): Promise<{ userId: string; newEmail: string } | { problem: "invalid" | "expired" }>` (read-only); `consumeEmailChangeToken(tx, stage, token): Promise<{ userId: string; newEmail: string } | { problem: "invalid" | "expired" }>` (one `DELETE ... RETURNING` by hash and stage prefix); `clearEmailChangeTokens(exec, userId: string): Promise<void>`; `pendingEmailChange(userId: string): Promise<{ newEmail: string; stage: EmailChangeStage } | null>` (newest unexpired).

- [ ] **Step 1: Failing tests:** identifier round-trip (lower-cases the email; `parse` refuses a password-reset identifier, a claim identifier (a bare email) and an unknown stage); `issueEmailChangeToken` deletes by a condition rendering `like 'email-change-%:<userId>:%'` before inserting `{ identifier, token: sha256(raw), expires: now + 72h }`; `readEmailChangeLink` never deletes; `consumeEmailChangeToken("confirm", t)` where the stored row is an approve row → `invalid` (the stage prefix is in the delete condition: assert with `renderWhere`); an expired row → `expired`; a 63-character token → `invalid` with no query.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement** following `src/lib/passwordReset.ts` (shape check `/^[a-f0-9]{64}$/`, hash with `hashToken`).
- [ ] **Step 4: Run** it. Expected: PASS.
- [ ] **Step 5: Commit** `feat(auth): two-stage email-change tokens`.

### Task 4: Email-change actions and emails

**Files:**
- Create: `src/lib/emailChangeEmails.ts`, `src/app/actions/emailChange.ts`
- Test: `tests/signup/emailChange.test.ts`

**Interfaces:**
- Consumes: Task 3's functions; `endSessions`; `notifyAgencyAdmins`; `canSendAccountEmail`; `writeAuditLog`.
- Produces: `maskEmail(email: string): string` (`"jordan.ellis@agency.org"` → `"j***@agency.org"`); `emailChangeMailer: { approve(to: string, link: string, newEmail: string, agencyName: string): Promise<void>; confirm(to: string, link: string): Promise<void>; changed(to: string, maskedNewEmail: string): Promise<void> }`; actions `requestInterpreterEmailChange(input: { interpreterId: string; newEmail: string }): Promise<{ success: true; message: string } | { success: false; error: string; fieldError?: string }>`, `approveEmailChange(formData: FormData): Promise<never>`, `confirmEmailChange(formData: FormData): Promise<never>`.

- [ ] **Step 1: Failing tests** (harness; `next/navigation` redirect caught as in `tests/signup/claim.test.ts`; `mock.method` on `emailChangeMailer`):
  - request: non-agency → not allowed; not on roster → `"That interpreter isn't on your roster."`; shadow (no `userId`) → `"They don't have a sign-in yet. Edit their email directly."`; `newEmail` equal to the current one in any case → fieldError `"That's already their email."`; a `.invalid` address → fieldError `"Enter a real email address."`; in use by another login or profile → fieldError `"That address can't be used. Choose another."`; audit count 1 in the last 2 minutes → `"A request was just sent. Try again in a couple of minutes."`.
  - request success: an approve token row for `email-change-approve:<userId>:<new lower-cased>`; `approve` mail sent to the CURRENT login address (never the new one) with `/email-change/approve?token=`; audit `email_change_requested` whose details contain no `@`; message `"Request sent. They approve it from their current email, then confirm the new address."`.
  - approve: bad token → redirect `/email-change/approve?error=invalid`, nothing written; new address taken meanwhile → `error=taken`; success → approve row spent, confirm row issued, `confirm` mail to the NEW address with `/email-change/confirm?token=`, audit `email_change_approved`, redirect `/email-change/approve?sent=1`; the `confirm` mail throwing → redirect `error=send` (the interpreter can ask the agency to request again; nothing about the sign-in has changed).
  - confirm: an approve token → `error=invalid`; taken (including a `23505` from the update) → `error=taken` with no update of `users`; success → `users.email` and `interpreters.email` (where `user_id` = the login) set to the new address, a `user_security` upsert (sessions ended), deletes of email-change tokens, `password-reset:<old>` and `<old>` identifiers, `changed` mail to the OLD address with the masked new one, audits `interpreter_email_changed` (no `@` in details) and `password_reset_completed` (`via=email_change`, userEmail = new), redirect `/login/interpreter?emailChanged=true`.
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement.** Mails built with `buildTerpDeskEmail` like `accountEmail.ts`, delivered through a local `deliver` that logs the link outside production. Approve mail: subject `Approve a change to your terpDESK sign-in email`, says the agency (by `DEFAULT_AGENCY_NAME`) asked to change it to the new address, button `Approve the change`, footer: nothing changes unless approved, the link expires in 3 days. Confirm mail: subject `Confirm your new terpDESK sign-in email`, button `Confirm this address`, 24 hours. Changed notice: your sign-in email was changed to `<masked>`; if you did not approve this, contact your agency. The confirm transaction: consume, check the login is an interpreter, re-check the address is free (`lower(...)` on `users` and `interpreters`, excluding the person's own profile), update both rows, `endSessions(tx, userId, null)`, `clearEmailChangeTokens`, delete the old address's reset and claim rows. After it: audits, the notice (best effort, never undoes the change), `notifyAgencyAdmins({ type: "agency", href: "/interpreters/<id>", title: "Email change confirmed", message: "<display name> confirmed their new sign-in email." })`, drop the session cookies if the browser was signed in as that login (as `verifyClaim` does), redirect.
- [ ] **Step 4: Run** it, then `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(roster): agency-requested email change, approved by the interpreter and confirmed at the new address`.

### Task 5: Pages, the agency control, the sign-in notice, docs

**Files:**
- Create: `src/app/email-change/approve/page.tsx`, `src/app/email-change/confirm/page.tsx`, `src/components/auth/EmailChangeCard.tsx`, `src/components/interpreters/detail/RequestEmailChange.tsx`
- Modify: `src/app/robots.ts`, `src/app/(dashboard)/interpreters/[interpreterId]/page.tsx`, `src/components/interpreters/detail/EditInterpreterDetails.tsx`, `src/components/auth/LoginCredentialsStep.tsx` and the interpreter login page that passes `claimed`, `security.md`
- Test: `tests/signup/emailChangePages.test.ts`

**Interfaces:**
- Consumes: `readEmailChangeLink`, `pendingEmailChange`, `approveEmailChange`, `confirmEmailChange`, `requestInterpreterEmailChange`.
- Produces: `EmailChangeCard({ stage, token, newEmail, error, sent }: { stage: EmailChangeStage; token: string; newEmail: string | null; error: string | null; sent: boolean })` (server-safe markup: a form posting to the stage's action with a hidden token, or the error, or "Check <new address> for a link to finish."); `RequestEmailChange({ interpreterId, name, pending }: { interpreterId: string; name: string; pending: { newEmail: string; stage: EmailChangeStage } | null })`.

- [ ] **Step 1: Failing tests:** `EmailChangeCard` renders a `<form>` with `<input type="hidden" name="token">` and the new address for a good link, the error text and no form for `invalid`/`expired`/`taken`/`send`, and the "check your new inbox" text for `sent`; both pages export `metadata` with `robots: { index: false, follow: false }` and `referrer: "no-referrer"`; `robots()` disallows `/email-change`; `requiredRoleForPath("/email-change/approve")` and `("/email-change/confirm")` are `null` (public); `RequestEmailChange` with `pending { stage: "approve" }` shows `Waiting for <name> to approve the change to <new>.` and with `"confirm"` shows `Waiting for <new> to be confirmed.`; `LoginCredentialsStep` with `emailChanged` shows `Your sign-in email was changed. Sign in with your new address.`
- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Implement.** Pages follow `src/app/verify-claim/page.tsx` (read-only check on open, `force-dynamic`, error copy per problem: invalid, expired, taken, send). The detail page loads `pendingEmailChange(userId)` for a registered interpreter (look up `interpreters.user_id` scoped to the roster) and shows `RequestEmailChange` beside the email row: a `Request email change` button opening a dialog with one email field, the action's field error, and the pending line. `EditInterpreterDetails`'s registered-email hint becomes "They sign in with this address. Use Request email change to switch it; they approve it by email." `security.md`: a short section for agency email changes (two hops, tokens, what is ended and notified), invitations (reuse of the verified sign-up, the neutral answers) and the roster rate field (agency-only, single-column save).
- [ ] **Step 4: Run** it, the whole suite (`npm test`), `npm run lint`, `npx tsc --noEmit`. Expected: all green; name any red test in the ledger.
- [ ] **Step 5: Commit** `feat(roster): email-change pages, the agency request control and the sign-in notice`.

### Task 6: Headless browser pass on a throwaway local database

**Files:** none committed (scripts in the session scratchpad).

- [ ] **Step 1: Copy the database.** With `SHOTS_ADMIN_URL` (loopback only), `CREATE DATABASE terpdesk_roster_verify TEMPLATE terpdesk_shots` (refuse to run if the admin URL's host is not `localhost`/`127.0.0.1`). Expected: the copy exists.
- [ ] **Step 2: Start a dev server** (`next dev -p 3931`, so every account link is logged and nothing is sent) with `DATABASE_URL` pointing at the copy, `NEXTAUTH_URL=http://localhost:3931`, and `AWS_ENDPOINT_URL=http://127.0.0.1:9` plus dummy AWS keys so any stray SES call fails locally. Expected: `/login/agency` answers 200.
- [ ] **Step 3: Drive it** with `playwright-core` and the installed Chrome at 1440 and 390 (agency sign-in uses the shots persona's admin and `SHOTS_PASSWORD`), each an explicit pass or fail:
  - Rates: a roster card shows the non-state rate; edit it to 61.25 and save; reload shows `$61.25/hr`; the database row's `state_rate` and `king_county_rate` are unchanged.
  - Invite: add `Riley Test <riley.test@riverbend-terps.example>`; the toast says an invitation was sent; the server log has a `/signup/interpreter/confirm?token=` link; open it, set a password, accept terms; sign in at `/login/interpreter` as Riley; the roster now shows Riley as a Registered App User. Resend invite on another shadow card shows the success toast; pressing it again shows the cooldown message.
  - Typo cleanup: invite a shadow, change its email on the detail page, the first link now says it is not valid.
  - Email change: on a registered interpreter's page, request a change to a new `.example` address; the pending line shows; the approve link (from the log) shows the new address and approving says to check the new inbox; the confirm link confirms and lands on sign-in with the notice; sign-in with the old address fails, with the new one works; a session opened before the change is signed out.
  - Keyboard: the rate field and the email-change dialog work with Tab, Enter and Escape; no console errors.
- [ ] **Step 4: Clean up.** Stop the server, `DROP DATABASE terpdesk_roster_verify`, and record the results in the ledger.

### Final review and fix pass

- [ ] Whole-branch review by a fresh reviewer on the most capable model (`review-package` from the merge base, the spec, this plan with its Review Focus, the ledger rulings). Fix Critical and Important findings in one pass, each with a failing test first, then the whole suite. Ledger the minors. Stop and report; do not merge.
