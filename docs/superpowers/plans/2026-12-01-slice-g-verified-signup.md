# Slice G: Verified Sign-Up and Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Public interpreter sign-up that creates nothing until the email is proven, server-checked join codes, and agency tools that refuse non-roster interpreters.

**Architecture:** A pending-signup table holds requests; the login and profile link are created only by the confirm action, and sign-in stays the existing flow. Join codes are hashed rows checked by the existing connection action. One roster helper guards the agency paths.

**Tech Stack:** Next.js 14.2 App Router, Drizzle with postgres-js, next-auth v4, zod, node test runner with `tests/availability/harness.ts`, playwright-core.

**Spec:** `docs/superpowers/specs/2026-12-01-slice-g-verified-signup-design.md` (approved 2026-12-01, all six calls)

## Global Constraints

- Never apply a migration to production. `0019_signup.sql` goes to `terpdesk_demo` only.
- **Do not push Tasks 2 to 8 until the owner confirms** either that `0019` is on production or that pushing `main` does not deploy. The repo is linked to a Vercel project (`.vercel/repo.json`), and a deploy before `0019` turns off sign-up and joining. Task 1 needs no migration and may be pushed on its own.
- Every file under 300 lines; zero `any` in new code; no em-dashes in UI or email copy.
- Styling: reuse `LoginShell` (it renders `BrandLockup` through `Logo`) and tokens only: `var(--forest)` (#0B3B32), `var(--canvas)` (#F9F8F4), mint `rgb(var(--mint-dot-rgb))` (#10B981). No hex literals.
- Unchanged: `authorize()` in `lib/auth/options.ts`, `lib/passwordReset.ts`, `/reset-password`, `lib/emailGate.ts`, `user_mfa_devices` and MFA code, `VerificationBanners`.
- No change to the `users`, `interpreters` or `agency_interpreters` tables.
- Audit rows carry ids only. Logs go through `logError`. No token, code, name or email in a log.
- Every `"use server"` export is a public endpoint: validate with zod, authorize first, export only actions.
- Offline test env: `EMAIL_SILENT_MODE=true DATABASE_URL=postgres://nobody:none@127.0.0.1:1/none NEXTAUTH_SECRET=test-secret`.
- Test command: `node --import tsx --experimental-test-module-mocks --test "tests/**/*.test.ts"` (773 pass today).
- End commit messages with the session's attribution line.

## Review Focus

1. A legacy unlinked interpreter who is signed in confirms a claim: they must land on sign-in with the notice, not bounce between sign-in and Home. (Task 6)
2. The address differs only by case or spaces from `interpreters.email`: it is the same person, linked, never duplicated. (Task 5)
3. The confirm button pressed twice, or two tabs: one account; the second try gets a plain message, not an error page. (Task 5)
4. A join code typed lower-case, spaced or without hyphens works; `north123` and junk get the one invalid message. (Task 3)
5. Code deployed before `0019`: sign-up and joining say unavailable; sign-in and password reset work. (Tasks 3, 4, 9)

## File map

| File | Responsibility |
|---|---|
| `src/lib/rosterMember.ts` (new) | Is this interpreter on the agency's roster |
| `src/db/migrations/manual/0019_signup.sql`, `src/db/signupSchema.ts` (new) | Three new tables |
| `src/lib/validation/signup.ts` (new) | Request and completion schemas |
| `src/lib/joinCodes.ts` (pure), `src/lib/joinCodeStore.ts`, `src/app/actions/joinCodes.ts`, `src/components/interpreters/JoinCodeCard.tsx` (new) | Join codes |
| `src/lib/signup/{throttle,emails,request,complete}.ts`, `src/app/actions/signup.ts` (new) | Sign-up |
| `src/app/signup/interpreter/page.tsx`, `.../confirm/page.tsx`, `src/components/auth/{SignupForm,CompleteSignupForm}.tsx` (new) | Screens |

---

### Task 1: Agency paths refuse non-roster interpreters

**Files:**
- Create: `src/lib/rosterMember.ts`, `tests/signup/isolation.test.ts`
- Modify: `src/app/actions/createOffer.ts`, `src/app/api/offers/dispatch/route.ts`, `src/app/actions/interpreterFit.ts`, `src/app/actions/addExternalInterpreter.ts`, `tests/availability/characterization.test.ts`, `tests/availability/personalJobConflict.test.ts`
- Delete: `src/app/actions/createShadowInterpreter.ts` (no importer; the modal imports `addExternalInterpreter` directly)

**Interfaces:**
- Produces: `isRosterMember(ids: string | readonly string[], opts?: { activeOnly?: boolean }): Promise<boolean>`. True when any UUID among `ids` has an `approved` row for `DEFAULT_AGENCY_ID` (`activeOnly` also requires `isActive`). Non-UUIDs are ignored; no UUID means false without a query. Calls `ensureAgencyInterpreterColumns()`. Errors propagate.
- Produces: `NOT_ON_ROSTER_MESSAGE = "That interpreter isn't on your active roster."`

- [ ] **Step 1: Write the failing tests** (`tests/signup/isolation.test.ts`, agency session, `state.rows.agency_interpreters = []` unless said)

```ts
it("createOffer refuses a non-roster interpreter and inserts nothing")
// result: { success: false, error: NOT_ON_ROSTER_MESSAGE }; !state.ops.includes("insert:offers")
it("dispatch answers 400 with the same message and reads no interpreter email")
it("fit check answers not_shared for a non-roster id without reading offers, busy_blocks or personal jobs")
// assert.deepEqual(state.ops.filter(o => /offers|busy_blocks|personal_jobs/.test(o)), [])
it("fit check condition is scoped to the agency, approved status and the asked ids") // renderWhere params
it("a failed roster read refuses the offer and sends nothing")
it("add external: an off-roster address in use never names the person")
// error === "That email is already in use. Ask them to join with your join code."; error excludes the stored name
it("add external: an on-roster address keeps today's message")
it("createShadowInterpreter no longer exists") // existsSync false
it("unchanged surfaces stay roster-only") // source assertions on roster.ts (status approved), directBookingFlow.ts (activeOnly: true), verificationAssignment.ts, jobImport/roster.ts, workbookImport/persist.ts, agencyInterpreterView.ts, staffInsuranceAccess.ts, websiteProfiles.ts
```

- [ ] **Step 2: Run** `... --test tests/signup/isolation.test.ts`. Expected: FAIL (module `@/lib/rosterMember` missing).
- [ ] **Step 3: Implement.** `createOffer`: check right after parsing (`activeOnly: true`), before any other read; a thrown check returns "We couldn't check the roster, so the offer wasn't sent. Please try again." Dispatch route: same check after parsing, status 400. `checkInterpreterFit`: after `resolveInterpreterIds`, `if (!(await isRosterMember(targetIds))) return { fit: "not_shared" }` before the conflict check. `addExternalInterpreter`: for an existing row choose the message by `isRosterMember(existing.id)`.
- [ ] **Step 4: Fix fixtures.** In the two availability test files set `state.rows.agency_interpreters = [{ interpreterId: ME }]` in every `checkInterpreterFit` and `getInterpretersFitForJob` case. Change no expected value.
- [ ] **Step 5: Run the whole suite.** Expected: all pass. Run `npx tsc --noEmit` and `npx next lint`: clean.
- [ ] **Step 6: Commit** `fix(roster): offers, fit checks and add-interpreter refuse or hide non-roster interpreters`

### Task 2: Migration, schema and validation

**Files:**
- Create: `src/db/migrations/manual/0019_signup.sql`, `src/db/signupSchema.ts`, `src/lib/validation/signup.ts`, `tests/signup/validation.test.ts`

**Interfaces:**
- Produces tables and Drizzle objects `interpreterSignups`, `agencyJoinCodes`, `userTermsAcceptances`:
  - `interpreter_signups`: `id uuid pk`, `email varchar(255) not null`, `name varchar(100) not null`, `phone varchar(20) not null`, `token_hash char(64) unique`, `expires_at timestamptz`, `ip_hash char(64) not null`, `created_at timestamptz not null default now()`, `CHECK ((token_hash IS NULL) = (expires_at IS NULL))`; indexes `(email, created_at)`, `(ip_hash, created_at)`
  - `agency_join_codes`: `id uuid pk`, `agency_id text not null`, `code_hash char(64) not null unique`, `code_hint char(4) not null`, `created_by_user_id uuid references users on delete set null`, `created_at`, `expires_at timestamptz not null`, `revoked_at timestamptz`; `UNIQUE (agency_id) WHERE revoked_at IS NULL`
  - `user_terms_acceptances`: `user_id uuid references users on delete cascade`, `terms_version varchar(40)`, `accepted_at timestamptz not null default now()`, primary key `(user_id, terms_version)`
- Produces: `signupRequestSchema` (`name`, `email`, `phone` with the exact rules and messages of today's `registerInterpreterSchema`, plus honeypot `website` defaulting to `""`); `completeSignupSchema` (`token` `/^[a-f0-9]{64}$/`, `name`, `phone`, `password: passwordSchema`, `confirmPassword` equal ("The passwords do not match."), `acceptTerms: true` ("Accept the Terms and Privacy Policy to continue.")); types `SignupRequestInput`, `CompleteSignupInput`.

- [ ] **Step 1: Failing tests:** email is trimmed and lower-cased; every bad field reports at once; `acceptTerms: false` and a mismatched password fail with the messages above; no `password` key in the request schema's output; the SQL file creates exactly three tables and contains no `ALTER TABLE`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Write the SQL (idempotent, `IF NOT EXISTS`, header comment like `0018_expenses.sql`), schema file and validation.**
- [ ] **Step 4: Run, expect PASS.**
- [ ] **Step 5: Apply to `terpdesk_demo`** with a scratchpad script that asserts `current_database() = 'terpdesk_demo'`, runs the file twice and lists the three tables.
- [ ] **Step 6: Commit** `feat(signup): 0019 tables and validation`

### Task 3: Join codes

**Files:**
- Create: `src/lib/joinCodes.ts`, `src/lib/joinCodeStore.ts`, `src/app/actions/joinCodes.ts`, `src/components/interpreters/JoinCodeCard.tsx`, `tests/signup/joinCodes.test.ts`
- Modify: `src/app/actions/agencyConnections.ts`, `src/context/GlobalContext.tsx`, `src/app/(interpreter)/agencies/page.tsx`, `src/app/(dashboard)/interpreters/InterpretersPageClient.tsx` (render the card above `JoinRequestsTab`; the file is at 295 lines, so add only the import and the element)

**Interfaces:**
- `joinCodes.ts`: `JOIN_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"`, length 12, `JOIN_CODE_TTL_DAYS = 180`, `MAX_WRONG_CODES = 5`, `WRONG_CODE_WINDOW_MS = 900_000`; `generateJoinCode(): string` (`XXXX-XXXX-XXXX`, `crypto.randomInt`); `normalizeJoinCode(raw: unknown): string | null` (upper-case, drop spaces and hyphens, exactly 12 alphabet characters); `hashJoinCode(normalized: string): string` (SHA-256 hex).
- `joinCodeStore.ts`: `readActiveJoinCode(agencyId)`: `Promise<{ hint: string; expiresAt: string } | null>`; `replaceJoinCode(agencyId, userId)`: `Promise<{ code: string; hint: string; expiresAt: string }>` (one transaction: revoke, insert); `revokeJoinCodes(agencyId): Promise<void>`; `agencyForCode(normalized): Promise<string | null>` (hash match, not revoked, not expired).
- `actions/joinCodes.ts` (all `requireRole("agency")`): `getJoinCodeStatus()`, `createJoinCode()`, `turnOffJoinCode()`. A `42P01` gives `not_ready`. Audit `join_code_created` / `join_code_revoked`.
- `requestAgencyConnection(codeInput: string)`: signature type unchanged (`RequestConnectionResult`); everything after resolving the agency id stays as today.
- Messages: invalid "That code is not valid. Ask the agency for a current one."; locked "Too many wrong codes. Wait 15 minutes and try again."; missing tables "Joining with a code is not available yet. Please check back soon."

- [ ] **Step 1: Failing tests:** 1,000 generated codes match the format and use only the alphabet; `normalizeJoinCode("abcd efgh-jkmn")` returns `"ABCDEFGHJKMN"`; `"north123"`, 11 and 13 characters, `0` and `O` return null; action stores a 64-hex hash and 4-character hint and never the code (inspect `state.inserted`); roles other than agency are refused; a wrong, revoked or expired code returns the invalid message and writes `join_code_failed`; with `state.counts.audit_logs = 5` the locked message and no code lookup; a good code inserts a `pending` connection exactly as before; existing `approved` / `pending` / `rejected` / `revoked` answers unchanged; `state.errors.agency_join_codes` with code `42P01` gives the unavailable message; no file in `src/` contains `north123`; `GlobalContext.tsx` and the Agencies page contain no `join_code` or `accepts_join_requests`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.** Count failures from `audit_logs` (`action = "join_code_failed"`, this user id, inside the window) before the lookup. `GlobalContext.requestToJoinAgency` passes the typed text straight to the action; drop `join_code` and `accepts_join_requests` from `Agency`. Agencies page placeholder `XXXX-XXXX-XXXX`, helper "Ask the agency for their code. Joining one is optional." Card: status line "Active code ending 7QK2, expires Mar 1, 2027" or "No active join code"; buttons "Create new code" (confirm step when one exists) and "Turn off"; the new code appears once with Copy and "This code is shown only once."
- [ ] **Step 4: Run suite, tsc, lint. Expect PASS.**
- [ ] **Step 5: Commit** `feat(join): hashed, rotatable agency join codes checked on the server`

### Task 4: Asking to sign up

**Files:**
- Create: `src/lib/signup/throttle.ts`, `src/lib/signup/emails.ts`, `src/lib/signup/request.ts`, `src/app/actions/signup.ts`, `tests/signup/request.test.ts`
- Modify: `src/lib/timesheetEmail.ts` (add `from?: string` to `SendEmailOptions`; `Source: options.from ?? SENDER`)

**Interfaces:**
- `throttle.ts`: `type SignupCounts = { emailRecent: number; emailHour: number; ipHour: number; ipDay: number; allDay: number }`; `decideThrottle(c, dailyCap): "ok" | "email" | "ip" | "busy"` with limits 1 per 2 min and 5 per hour (email), 10 per hour and 30 per day (IP), `SIGNUP_DAILY_CAP` default 200; `readSignupCounts(email, ipHash, now)` as **one** `select` with filtered counts; `clientIp(headers: Headers): string` (`x-real-ip`, else first of `x-forwarded-for`, else `"unknown"`); `hashIp(ip: string): string` (HMAC-SHA-256 with `getAuthSecret()`).
- `emails.ts`: `canSendAccountEmail(): boolean` (false when `EMAIL_SILENT_MODE === "true"`, or demo mode without `EMAIL_FROM_ADDRESS`); `interface SignupMailer { link(to: string, link: string, claimsProfile: boolean): Promise<void>; haveAccount(to: string): Promise<void>; profileElsewhere(to: string): Promise<void> }`; `signupMailer: SignupMailer` using `buildTerpDeskEmail`, `purpose: "account"`, `from: process.env.EMAIL_ACCOUNT_FROM_ADDRESS?.trim() || undefined`. Subjects: "Confirm your email to create your terpDESK account", "You already have a terpDESK account", "About your terpDESK sign-up". No parameter carries a name.
- `request.ts`: `handleSignupRequest(input: unknown, deps: { ipHash: string; now: Date; mailer: SignupMailer }): Promise<SignupRequestResult>`, where `SignupRequestResult = { success: true } | { success: false; error: string; fieldErrors?: Partial<Record<"name" | "email" | "phone", string>> }`.
- `actions/signup.ts`: `requestInterpreterSignup(input: SignupRequestInput)`; reads `headers()`, and answers no sooner than `MIN_RESPONSE_MS = 800`.
- Messages: success screen "Check your email. If we can send to that address, a link will arrive in a few minutes."; IP "Too many requests. Try again later."; busy "Sign-up is busy. Try again tomorrow."; cannot send "Sign-up is not available right now."; missing tables "Sign-up is not available yet. Please check back soon."

Order inside `handleSignupRequest`: parse; filled honeypot returns success and does nothing; cannot send; counts and decision (`email` returns success and writes nothing); delete rows older than 7 days; classify (login by `lower(email)`, then profile by `lower(email)`, placeholder); insert one row (token and 24 h expiry only for new or claim); send one email; send errors are logged and still return success.

- [ ] **Step 1: Failing tests** (table-driven over the five address states): each returns `{ success: true }`; exactly the expected mailer method is called (none for a placeholder); a token hash is stored only for new and claim; nothing is ever inserted into `users` or `interpreters`; the mailer receives no name (assert on its arguments); the rendered emails contain no submitted name; the link is `${getBaseUrl()}/signup/interpreter/confirm?token=<64 hex>` and only its hash is stored. Throttle: boundary values for every limit; email throttle writes and sends nothing and still succeeds; IP and busy messages. Honeypot, silent mode, `42P01`, a throwing mailer. `sendEmail` passes `from` to SES and keeps the default without it.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run suite, tsc, lint. Expect PASS.**
- [ ] **Step 5: Commit** `feat(signup): sign-up requests with one answer for every address and throttling`

### Task 5: Confirming, screens and the redirect

**Files:**
- Create: `src/lib/signup/complete.ts`, both sign-up pages, `src/components/auth/SignupForm.tsx`, `src/components/auth/CompleteSignupForm.tsx`, `tests/signup/complete.test.ts`, `tests/signup/screens.test.ts`
- Modify: `src/app/actions/signup.ts`, `src/app/register/page.tsx` (becomes `redirect("/signup/interpreter" + query)`), `src/app/login/interpreter/page.tsx` (link only), `src/middleware.ts` (add `/signup/interpreter` to `ENTRY_PATHS` and `matcher`)
- Delete: `src/app/actions/registerInterpreter.ts`, `src/components/register-form.tsx`, `src/lib/validation/registerInterpreter.ts`

**Interfaces:**
- `complete.ts`: `readPendingSignup(token: string): Promise<{ email: string; name: string; phone: string } | { problem: "invalid" | "expired" | "unavailable" }>` (read only); `completeSignup(input: unknown): Promise<CompleteSignupResult>`, where `CompleteSignupResult = { success: true } | { success: false; error: string; fieldErrors?: Partial<Record<keyof CompleteSignupInput, string>>; problem?: "invalid" | "expired" }`.
- `actions/signup.ts` adds `completeInterpreterSignup(input: CompleteSignupInput)`.
- The sign-up page renders "Sign-up is not available right now." instead of the form when `canSendAccountEmail()` is false.
- Messages: missing tables (both functions) "Sign-up is not available yet. Please check back soon."; login exists "You already have an account. Sign in or reset your password."; linked elsewhere "This profile is already linked to another account. Contact your agency."; invalid link "This link is not valid. It may already have been used. Sign up again below."; expired "This link has expired. Sign up again below."

Transaction in `completeSignup` (hash the password with bcrypt cost 12 before it): `delete ... returning` the row by token hash; reject expired; delete other rows for the email; stop if a login exists; insert `users` (`interpreter`, `approved`); find profile by `lower(email)`; unclaimed: `update ... where user_id is null returning` (empty result rolls back), set name as `verifyClaim` does, leave phone, fill `agency_interpreters.user_id` where null; none: insert profile with the lower-cased email; linked: roll back; insert terms acceptance with `termsAndConditions.effectiveDate`. After commit: audit `interpreter_signup_completed` (`interpreterId=`), and for a claim also `interpreter_profile_claimed` plus the same `notifyAgencyAdmins` input `verifyClaim` sends. Unique violation `23505` returns the login-exists message.

- [ ] **Step 1: Failing tests** (replace `db.transaction` with `fn => fn(db)` as `tests/replyLink/store.test.ts` does): new, claim and linked-elsewhere paths; `A.Person@Example.com` stored on the profile links to a request for `a.person@example.com` and inserts no second profile (Review Focus 2); a second submit finds no row and returns the invalid message (Review Focus 3); `23505` returns login-exists; expired; `42P01` gives the unavailable message from both functions; unticked terms writes nothing; password stored only as a bcrypt hash; no session, cookie or `signIn` call in the source; audit rows carry ids only.
- [ ] **Step 2: Screen tests:** `/register` source calls `redirect` to `/signup/interpreter`; the three old files do not exist and nothing imports them; middleware lists the sign-up path and not the confirm path; the login page links `/signup/interpreter`; forms use `LoginShell`, `PasswordInput`, `PasswordRequirements`, `AgreementNotice`, no hex colour; terms checkbox is required and unticked; confirm page sets `robots` noindex and `referrer: "no-referrer"`.
- [ ] **Step 3: Run, expect FAIL. Step 4: Implement.** Forms use `react-hook-form` with `zodResolver`, one error per field. On completion `router.push("/login/interpreter?registered=true")`.
- [ ] **Step 5: Run suite, tsc, lint. Expect PASS.**
- [ ] **Step 6: Commit** `feat(signup): accounts are created at email confirmation; /register redirects`

### Task 6: Claim confirmation sets a password

**Files:**
- Modify: `src/app/actions/verifyClaim.ts`, `src/components/auth/ConfirmClaimForm.tsx`, `src/app/verify-claim/page.tsx`, `src/hooks/useLoginFlow.ts`, `src/components/auth/LoginCredentialsStep.tsx`, `src/components/login-form.tsx`
- Create: `tests/signup/claim.test.ts`

**Interfaces:**
- Form posts `token`, `password`, `confirmPassword`. Bad passwords redirect to `/verify-claim?token=<token>&retry=password`, which still shows the form with the rule that failed in general words.
- First-time link only: update `users.passwordHash`, `endSessions(tx, userId, null)`. A replay inside the 5-minute grace changes nothing. Both redirect to `/login/interpreter?claimed=true`.
- If the browser's current session (read before the transaction) belongs to that login, delete `next-auth.session-token` and `__Secure-next-auth.session-token` with `cookies().delete` so sign-in does not bounce.
- `useLoginFlow` returns `claimed: boolean`; the notice reads "Password set. Please sign in."

- [ ] **Step 1: Failing tests:** first claim updates the password and ends sessions before linking; replay writes no password; short or mismatched password writes nothing and keeps the token; another account's profile still refused with no password change; cookie deletion only for the matching session; token checks and staff notice as today.
- [ ] **Step 2: Run, expect FAIL. Step 3: Implement. Step 4: Suite, tsc, lint pass.**
- [ ] **Step 5: Commit** `fix(claim): confirming a profile claim sets a new password and ends old sessions`

### Task 7: Onboarding on the existing card

**Files:**
- Modify: `src/components/interpreter/StandaloneSteps.tsx`, `src/components/interpreter/home/GettingStartedCard.tsx`, `tests/interpreter/standaloneEmpty.test.ts`

**Interfaces:**
- `StandaloneSteps` gains `variant?: "home"`. Only then: a step "Log your own work" (href `/my-work`, cta "Open My work", text "Record jobs you do outside an agency, with hours, miles and expenses. Agencies never see them.") placed before the agency step; the agency step text becomes "A join code is optional. If an agency gives you one, enter it on Agencies. Nothing is shared until they approve your request."; grid `md:grid-cols-2 xl:grid-cols-4`. `STANDALONE_STEPS` and the Jobs and Mileage output do not change.
- Card sentence: "About hours and mileage: hours and miles you submit for an agency job appear on Jobs and Mileage. Work you do outside an agency goes in My work."

- [ ] **Step 1: Update the card test** (the only expectations this slice changes): hrefs `["/interpreter-calendar", "/profile", "/my-work", "/agencies"]`; replace the "not available yet" assertion with `includes("goes in My work")`. Add: without `variant` the three hrefs and texts are as before. Leave the `STANDALONE_STEPS` and `MileageEmpty` tests untouched.
- [ ] **Step 2: Run, expect FAIL. Step 3: Implement. Step 4: Suite passes.**
- [ ] **Step 5: Commit** `feat(onboarding): getting-started card points to My work and optional join codes`

### Task 8: Owner report and documents

**Files:** Create `scripts/report-unrostered-accounts.ts`, `src/lib/signup/unrostered.ts`, `tests/signup/unrostered.test.ts`; modify `package.json` (script `report:unrostered`).

**Interfaces:** `readUnrosteredOpenSignups(): Promise<{ userId: string; interpreterId: string; createdAt: string }[]>`: logins with an `interpreter_registered` audit row whose profile has no `approved` roster row. The script prints the database name and ids only, and writes nothing.

- [ ] **Step 0:** Failing test (ids only in the result, no insert, update or delete op), implement, pass, commit `feat(signup): read-only report of old open sign-ups on no roster`.
- [ ] **Step 1:** `security.md` section 3: a documented exception for join codes (hashed, shown once, 180 days, revocable, reusable; staff approval is the state lock; wrong tries limited) and the sign-up link rules (hashed, 24 h, single use, nothing created before use).
- [ ] **Step 2:** Spec status becomes "approved", with a "What was built" note and any difference from the design.
- [ ] **Step 3: Commit** `docs(signup): security notes and slice G record`

### Task 9: Verification on `terpdesk_demo`

**Files:** scratchpad only (seed, stub and check scripts). Nothing here is committed.

- [ ] **Step 1:** `npx tsc --noEmit`, `npx next lint`, full suite. Expected: clean, all pass.
- [ ] **Step 2: Mail safety first. `.env` holds real AWS credentials.** Start a local HTTP stub on `127.0.0.1:3936` that records each SES request and returns a success reply. Build and start with: demo `DATABASE_URL`, `EMAIL_SILENT_MODE=false`, `AWS_ENDPOINT_URL_SES=http://127.0.0.1:3936`, `AWS_ACCESS_KEY_ID=fake`, `AWS_SECRET_ACCESS_KEY=fake`, no `AWS_PROFILE` or `AWS_SESSION_TOKEN`, `NEXT_PUBLIC_APP_URL` and `NEXTAUTH_URL` `http://localhost:3935`.
- [ ] **Step 3: Preflight.** One sign-up to an `example.invalid` address must appear in the stub. If it does not, stop the server and report. Do not continue.
- [ ] **Step 4: Browser check** (headless Chrome with `--disable-gpu --disable-dev-shm-usage --no-sandbox`, foreground, one width per run: 1280, 900, 390; zero horizontal overflow):
  - `/register` lands on `/signup/interpreter`; same screen text for a new and an existing address
  - link from the stub; password rules; terms required; sign in; four-step card; second use of the link
  - staff create a code (shown once), rotate, old code refused; interpreter joins typing it lower-case; approve
  - new person absent from the offer dropdown before approval and present after; a hand-made dispatch request for a non-roster id is refused
  - legacy unlinked account, **signed in**, claims: lands on sign-in with the notice, old password refused (Review Focus 1)
  - existing demo interpreter sign-in, password reset request, and agency sign-in with two-step still work
- [ ] **Step 5: Missing tables:** rename the three tables on the demo, check both unavailable messages, sign-in and reset; rename back in a `finally` (Review Focus 5).
- [ ] **Step 6:** Delete every synthetic row, confirm table names, stop server, stub and Chrome.
- [ ] **Step 7:** Report results. Push only under the push rule in Global Constraints.

## Cutover (owner actions, not part of execution)

1. Apply `0014` to `0019` to production in order (the onboarding step links to My work, which needs `0014`).
2. Confirm SES can send to any address, `EMAIL_SILENT_MODE` is off, and the host overwrites `x-real-ip` / `x-forwarded-for`.
3. Tell the agency `north123` stops working. Right after the migrations, and before or at the deploy, put the agreed code in place with `npx tsx scripts/seed-join-code.ts postgres <CODE>` (a dry run, then again with `--yes`; the code is not written down in this repository); running it again changes nothing, and it renews the code in its last 30 days. It refuses to replace a code staff already made unless `--replace` is given. Then deploy. Without it, staff make a code on Interpreters, Join requests.
4. Legal review of Terms and Privacy before public launch.
