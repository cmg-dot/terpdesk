# Slice G: verified sign-up and onboarding

Status: **approved by the owner on 2026-12-01, all six calls. Built; `0019_signup.sql` applied to `terpdesk_demo` only, not to production.** Task 1 (section 7) is on `main`; the rest waits on a local branch for the owner's approval of the production migrations. Plan: `docs/superpowers/plans/2026-12-01-slice-g-verified-signup.md`.

## What was built differently from the design below
- The claim confirmation changes the password only after the profile link is won, inside the same transaction; the first confirmation also drops this browser's session cookie when it belongs to that login.
- The development stand-in prints only sign-up links; the other two sign-up emails are silent outside production.
- The read-only owner report is `npm run report:unrostered`.
- **A join code the agency chooses (added 2026-12-02, owner request).** Besides the random code, staff can type their own (a short brand name with no year, so it stays valid), on the Join requests card. It is typed, stored and looked up in one normalization (capitals, spaces and hyphens ignored), must be 8 to 32 letters or numbers, and may not be the old browser code, `password`, number runs and similar. It lasts 365 days instead of 180, because it is meant to be handed out for a long time. It is far easier to guess than a random code, so approval by staff remains the only real gate (security.md 3). The entry box on Agencies no longer shows a random-code pattern. `scripts/seed-join-code.ts` puts the chosen code in place at cutover.

- **Silent Mode and account mail (2026-12-02).** Production runs with `EMAIL_SILENT_MODE=true`, which also stopped sign-up and password reset. `sendEmail` now lets `purpose: "account"` through; everything else stays muted. `/register` is a real `308` from the middleware, not a page that redirects once scripts run.

## Intent

Public sign-up has to be safe before a landing page sends strangers to it. An independent interpreter creates an account with no agency, proves they own the email address, and later connects to the agency with a code the agency controls. Nothing that works today for an existing account stops working.

Goals: no session, login or profile link before the email is proven; no way to learn from sign-up whether an address has an account; server-checked join codes; recorded Terms acceptance; unconnected interpreters unreachable from agency tools.

Non-goals: the landing page, social sign-in, CAPTCHA, changing an email address, account deletion, two-step verification for interpreters, multi-agency support, legal wording, applying anything to production.

Anti-goals: a second login, reset or onboarding system; a forced migration of existing accounts; any fallback to the old open sign-up.

## What exists today (read from code on 2026-12-01, not exercised against a running system)

| Area | Today |
|---|---|
| `/register` + `registerInterpreter` | Public. With no matching profile it creates the login **and a linked profile at once**, with no email proof. With an unclaimed agency profile it creates the login with the registrant's password, then emails a claim link. Says when an account exists. No throttle. |
| `verifyClaim` | A one-button POST. Links the profile to whichever login holds that address. |
| Join code | `north123` is hardcoded in `GlobalContext` and compared in the browser. `requestAgencyConnection` never checks a code. The staff join-request card says "Asked to join with your join code". |
| Sign-in | `authorize()` links an interpreter only through `interpreters.user_id`. Two-step verification is asked of **agency** logins only. |
| Password reset | Hashed single-use token, GET changes nothing, throttled per address from `audit_logs`, same answer for every address. |
| Onboarding | `GettingStartedCard` (Home, no approved agency) with `StandaloneSteps`. One sentence on it is out of date ("A log for jobs you do outside an agency is not available yet"). |
| Email | `sendEmail(..., { purpose: "account" })` skips the agency's per-interpreter switch and `EMAIL_ALLOWLIST`. Demo mode without `EMAIL_FROM_ADDRESS` and placeholder addresses still suppress it; `EMAIL_SILENT_MODE` does not (changed 2026-12-02, below). |

## Approaches considered

1. **A pending sign-up record; the account is created only at confirmation (recommended).** Nothing in `users` or `interpreters` exists until the address is proven, so sign-in, sessions and agency tools need no new "unverified" rule. Cost: one new table and a confirm page.
2. A `users` row flagged unverified, refused by `authorize()`. Cost: changes the sign-in path every account uses, and leaves unproven rows that block the real owner.
3. Keep instant accounts and gate features until verified. Cost: every feature needs the gate, and one missed gate is the bug we have now.

## Design

### 1. Routes
- `/signup/interpreter`: the form. `/signup/interpreter/confirm?token=`: sets the password and creates the account.
- `/register` redirects to `/signup/interpreter` (query kept). The login page link points to the new address.
- The `registerInterpreter` action, `RegisterForm` and its schema are **deleted**: redirecting the page alone would leave the old public action callable.
- `/signup/interpreter` joins the middleware's entry pages (a signed-in person goes to their home). The confirm page does not.

### 2. Asking to sign up (`requestInterpreterSignup`, public)
Fields: name, email, phone, plus a hidden honeypot. **No password.** Format errors are shown as usual. Every accepted request gets one answer: "Check your email. If we can send to that address, a link will arrive in a few minutes."

| State of the address | One email sent | Link stored |
|---|---|---|
| No login, no profile | Confirm and set your password | yes |
| No login, unclaimed agency profile | The same, saying it connects an existing profile | yes |
| A login exists (either role) | You already have an account: sign in or reset your password | no |
| No login, profile linked to a different login | Contact your agency or support | no |
| Placeholder address | none | no |

Same queries in every branch, send errors are caught and logged by code only, and the answer is never faster than a fixed floor (about 800 ms), so timing does not tell the branches apart.

**The typed name never appears in any email.** Otherwise anyone could send their own text to any inbox from our sender.

### 3. Throttling
Every request is one row in `interpreter_signups`, so all limits count from that table.
- Per address: 1 per 2 minutes, 5 an hour (the password-reset numbers). Over it: the normal answer, nothing sent.
- Per IP: 10 an hour, 30 a day. Over it: "Too many requests. Try again later." (independent of the address).
- All sign-ups: 200 a day (`SIGNUP_DAILY_CAP`). Over it: "Sign-up is busy. Try again tomorrow."
- The IP comes from the hosting proxy's header and is stored only as an HMAC. Rows older than 7 days are deleted when a new one is written.

### 4. Confirming (`completeInterpreterSignup`)
- Link: 32 random bytes, stored as SHA-256, valid 24 hours, single use. Opening it changes nothing.
- This is the password-reset pattern (hashed token, read-only page, one `DELETE ... RETURNING` inside the transaction, the same per-address limits). It has its own table instead of `verification_tokens` and `audit_logs` because a pending sign-up has no login yet and carries a name, a phone number and an IP hash. `lib/passwordReset.ts` is not changed.
- The page shows the address (fixed), name and phone (editable), password and confirmation, and a required, unticked **"I agree to the Terms & Conditions and Privacy Policy"**.
- One transaction: consume the token and every other pending link for the address; stop if a login now exists; create the login; then, for the profile with that address:
  - unclaimed: link it, fill `agency_interpreters.user_id` where empty, and send the existing "Profile claimed" staff notice (what `verifyClaim` does today; the agency's phone number is not overwritten);
  - none: create it;
  - linked to another login: roll back with a plain message.
- Record the Terms acceptance, write an audit row (ids only), and go to `/login/interpreter?registered=true`, the notice that page already has. **No automatic sign-in**, so there is no second path to a session.

### 5. Existing accounts: nothing forced
- Linked accounts: no change, no new prompt, no verified flag.
- Unlinked accounts from the old form still sign in. "Resend link" on Home still works.
- **Claim confirmation now asks for a new password** (old links still open it). It sets the password, ends that login's sessions, links the profile, then goes to sign-in with "Password set. Please sign in." A stranger who pre-registered the address therefore loses access the moment the real owner confirms.
- Someone whose address was taken by the old form can already recover it with `/reset-password`.
- Owner report (read only, run on request): interpreter logins created by the old form that are on no roster, for a human to review. Nothing is changed automatically.

### 6. Join codes
- Table `agency_join_codes`: agency id, SHA-256 of the code, last four characters for display, creator, created, expires, revoked. At most one active code per agency.
- Code: 12 characters from an unambiguous alphabet (about 60 bits), shown as `XXXX-XXXX-XXXX`, **shown once** with Copy. Expires after 180 days.
- Staff (Interpreters, Join requests tab): see "Active code ending 7QK2, expires Mar 1, 2027"; **Create new code** (revokes the old one); **Turn off**. Agency role only; audit rows carry ids.
- Interpreter (Agencies page): `requestAgencyConnection` takes the **code**, not an agency id. The server hashes it and finds the agency; the existing pending, approved, declined and revoked handling is unchanged. Wrong, expired or off all answer "That code is not valid. Ask the agency for a current one."
- 5 wrong codes in 15 minutes per login pauses attempts.
- The browser's `join_code` and `accepts_join_requests` are removed. Pending requests and connections are untouched.
- `security.md` gains an exception: a join code is reusable, so staff approval is its state lock.
- Codes are optional: sign-up never asks for one.

### 7. Isolation: unconnected interpreters stay out of agency tools

| Surface | Today | Slice G |
|---|---|---|
| Dispatch and staffing dropdowns | approved, active roster only | unchanged, tested |
| Direct assignment and auto-book | active roster required | unchanged, tested |
| State verification assignment, historical job import, workbook import | roster only | unchanged, tested |
| Interpreter detail, staff insurance, website profiles | roster only | unchanged, tested |
| Billing and payroll ledgers | only people with offers, hours or timesheets on a job | closed by the `createOffer` and dispatch rows below, tested |
| Operational email | muted without an enabled roster entry | unchanged, tested |
| `createOffer` | **no roster check**; "not shared" does not block | require an approved, active roster entry |
| `POST /api/offers/dispatch` | **no roster check** | the same requirement |
| `checkInterpreterFit` (and the job page's fit list) | **reads the calendar before any roster check**, so it can answer "unavailable" about anyone | non-roster answers "not shared" without reading anything |
| `addExternalInterpreter` | **names the existing person** for any email in use | off roster: "That email is already in use. Ask them to join with your join code." On roster: as today |
| `createShadowInterpreter` | no caller, yet a callable action that returns any person's row by email | delete it |

Existing offers and bookings are not rechecked or altered.

How this stays compatible with what works today:
- **Callers.** `createOffer` and the dispatch route are called only from the staffing panel, one right after the other, with a person picked from the active-roster dropdown. Neither is used to resend an older offer. A refusal reuses the direct-assignment wording, "That interpreter isn't on your active roster."
- **Fit check.** "Non-roster" means no approved entry. For roster people the order is unchanged: a clash first, then sharing, then hours. Auto-book already refuses non-roster people; it now does so one step earlier, with its "outside the availability" message.
- **Existing tests.** The fit-check tests (`characterization.test.ts`, `personalJobConflict.test.ts`) run with no roster rows, so each needs an approved roster row added to its fixtures. Their expected results stay as they are.

### 8. Onboarding: extend the card that exists
- `GettingStartedCard` gains one step, "Log your own work" (`/my-work`), replaces the out-of-date sentence, and the agency step says a code is optional and entered on Agencies.
- `StandaloneSteps` stays as it is on Jobs and Mileage. No progress is stored and no second onboarding screen is added.

### 9. Email behaviour
- All sign-up mail uses `purpose: "account"`, which skips `checkRecipient` in `emailGate.ts`: never muted by the roster switch or `EMAIL_ALLOWLIST`. `emailGate.ts` is not changed, so a new unconnected interpreter stays muted for all operational mail.
- `EMAIL_SILENT_MODE` mutes everything the system sends on its own, but **not account mail** (changed 2026-12-02, owner request): sign-up, password reset and security notices are sent because the recipient just asked for them. Every account-category sender is triggered by the person's own action (sign-up, resend, reset, password change, two-step changes), never by a bulk job.
- If the environment cannot send account mail (demo mode without a sender), the page says "Sign-up is not available right now" and the action refuses. This depends on the server, never the address.
- Sender: new optional `EMAIL_ACCOUNT_FROM_ADDRESS` for sign-up mail only, falling back to today's sender. Reset and operational mail are unchanged.
- The development link printed to the console keeps its existing rule (never in production).

### 10. Data (`0019_signup.sql`, additive, idempotent)
- `interpreter_signups(id, email, name, phone, token_hash unique null, expires_at null, ip_hash, created_at)`; indexes on `(email, created_at)` and `(ip_hash, created_at)`.
- `agency_join_codes(id, agency_id, code_hash unique, code_hint, created_by_user_id, created_at, expires_at, revoked_at)`; one partial unique index for the active code.
- `user_terms_acceptances(user_id, terms_version, accepted_at)`, primary key on the first two. The version is the Terms' effective date.
- No change to `users`, `interpreters` or `agency_interpreters`.

### 11. Cutover and fallback
1. Apply `0019` to production (owner approval), **then** deploy.
2. Staff create the first join code. `north123` stops working at deploy; tell the agency beforehand.
- Without the tables (`42P01`), sign-up and joining say "not available yet". Neither falls back to the old behaviour. Sign-in, reset and existing connections are unaffected.
- Rolling back the deploy is safe; the tables can stay.

## Parts

New: `db/signupSchema.ts`, the migration, `lib/signup/{request,complete,throttle,emails}.ts`, `lib/validation/signup.ts`, `lib/joinCodes.ts`, `app/actions/signup.ts`, `app/actions/joinCodes.ts`, the two sign-up pages and forms, `components/interpreters/JoinCodeCard.tsx`.
Changed: `/register`, interpreter login link, middleware, `verifyClaim` and its form, `agencyConnections`, `GlobalContext`, Agencies page, Join requests tab, `createOffer`, dispatch route, `interpreterFit`, `addExternalInterpreter`, `GettingStartedCard`, `security.md`.
Untouched: `authorize()`, `/login/interpreter` apart from its sign-up link, `/reset-password` and `lib/passwordReset.ts`, two-step verification (`user_mfa_devices`), `emailGate.ts`, `VerificationBanners`.
Every new file under 300 lines, no `any`, no em-dashes in copy.

## Proof

- **Unit and action tests:** every row of the address table gives the same answer and at most one email; limits; token expiry, reuse and race; no `users` row before confirmation; claim path sets the password only at confirmation; legacy claim; join code hashing, rotation, expiry, lockout; one test per isolation row; no name in email; nothing secret or personal in audit rows; `42P01`; the old action is gone.
- **Regression:** the existing suite (773), sign-in in both portals, agency two-step verification, password reset.
- **Real browser, `terpdesk_demo`, production build, 1280, 900 and 390 px:** sign up, confirm (the test seeds a pending row with a known token, because production builds print no links and the demo sends no mail), sign in, onboarding card, staff create a code, join, approve, confirm the new person then appears in dispatch and did not before. Synthetic rows removed afterwards.

## Before public launch (not code)
- Legal review of Terms and Privacy for individual subscribers (today's text is written for agencies).
- Confirm production email can reach any address (SES out of sandbox) (silent mode may stay on: it no longer stops account mail).
- Confirm which header the host sets for the client IP.
- Migrations `0014` to `0018` in production.

## Calls made in this draft, for you to confirm
1. The password is set at confirmation for **every** sign-up, not only the claim path.
2. Old claim links and "Resend link" also require a new password.
3. The Terms checkbox is on the confirm step, because the person who asked may not own the address.
4. No join-code field on sign-up; codes expire after 180 days and are shown once.
5. A separate optional sender for sign-up mail.
6. The agency actions marked in section 7 start refusing non-roster interpreters. Their screens only ever offer roster people.
