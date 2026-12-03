# terpDESK Security & Backend Hardening Rules

## 1. Zero Trust for Server Actions & Route Handlers
- Treat all files with `'use server'` and all routes in `/api/*` as public endpoints.
- Every mutating Server Action and API handler must validate the payload using a strict Zod schema (`schema.parse()`).
- Never pass raw request payloads directly into Drizzle ORM `.set()` or `.values()` calls. Only pass validated, picked fields.

## 2. Authorization & IDOR Prevention
- Never perform database mutations (`UPDATE`, `DELETE`) solely on a client-supplied ID.
- Always scope queries to the authenticated user's organization/agency or verify explicit role permissions before executing.

## 3. Token & Secret Handling
- Never store raw dispatch or magic link tokens in plain text in the database.
- Store SHA-256 hashes (`crypto.createHash('sha256').update(token).digest('hex')`). Compare hashes on lookup.
- Tokens must have an explicit expiration timestamp (`expiresAt`) and a one-time-use flag or state-lock check.
- **Documented exception: the calendar subscription link (`/api/calendar/feed/<secret>.ics`, `interpreter_calendar_feeds`).** A calendar app (Apple, Google) re-fetches the same address for months or years, so the link can be neither one-time nor expiring: an expiry would silently end the subscription. In place of expiry and one-time use it has these controls, all required:
  - The secret is 32 random bytes (256 bits), shown to the interpreter once when it is made or rotated, and stored only as its SHA-256. It is never logged, audited or returned again; the request path is never printed.
  - The interpreter can **revoke** it or **rotate** it (a new secret; the old one stops working at once) in one click, and the card shows when a calendar app last fetched it (`last_fetched_at`).
  - A revoked, unknown or malformed secret, or a database without the table, all get the identical `404`, so the answer reveals nothing.
  - Fetches are rate limited in the database (about 60 an hour per secret, `429` with `Retry-After`), counted in one atomic statement.
  - Events carry no PHI: the only titles are "terpDESK job", "Personal job" and "Busy" (plus, if the interpreter chooses, one generic setting category from `src/lib/genericSetting.ts`). Never a client, organization, address, meeting link, note, busy-block title or personal-job label.
  - The response sets `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex` and `Cache-Control: private`. Events a calendar app has already fetched cannot be recalled by revoking; the card says so.
- **Documented exception: open-times share links (`availability_share_links`).** The recipient reopens the link, so it is not one-time. All required: 256-bit secret shown once and stored only as SHA-256; a required expiry of at most 90 days; revocation per link; at most five active per interpreter; views rate limited in one atomic statement; one identical 404 for unknown, revoked or expired; read only, showing open times and a display name, with no job, setting, place, note or contact detail; no-referrer and noindex.

- **Sign-up links (`interpreter_signups`).** Public sign-up creates no login and no profile: the account is made only when the emailed link is confirmed. The link is 32 random bytes stored only as its SHA-256, valid 24 hours and used once; opening it changes nothing. Sign-up answers the same way for every address, sends at most one email, never puts the typed name in it, and is limited per address, per IP (stored as a keyed hash) and per day. Confirming a claim of an agency-made profile also sets a new password and ends that login's sessions.
- **Documented exception: agency join codes (`agency_join_codes`).** A join code is shared with many people, so it cannot be one-time. It has instead, all required: only its SHA-256 and last four characters stored; shown to staff once; an expiry (180 days for a random code of about 59 bits, 365 days for a code staff choose); revocation and rotation in one click (at most one active code per agency); wrong attempts limited per login and audited without the code. A code staff choose (for example a short brand name) has far fewer unknown bits and should be treated as guessable: it must be 8 to 32 letters or numbers, may not be a retired or common code (the old browser code, password, number runs and the like), and is typed, stored and looked up in one normalized form (capitals, spaces and hyphens ignored). The approval below is what makes that acceptable. Knowing a code grants nothing by itself: it records a request that agency staff approve, and that approval is the state lock. "Check code" on `/agencies` (`previewAgencyConnection`) is signed-in only, resolves the code through the same function as sending (`resolveJoinCode`, so it counts against the same per-login limit), writes nothing but that wrong-try row, and returns only the agency name and the caller's own status with it; sending checks the code again.

## 4. HIPAA & Logging Hygiene
- Do NOT output sensitive client, patient, or appointment details to terminal or production logs (`console.log`).
- Keep outbound email notifications free of Protected Health Information (PHI). Only include appointment time, generic setting (e.g., Medical, Legal, Educational), and format (Virtual / On-site).
- The setting in an email is always one of the fixed categories in `src/lib/genericSetting.ts` (Medical, Legal, Educational, Mental Health, Social Services, Employment, General), never the form's own words.
- One exception to "no organization in email": the interpreter OFFER email may carry an Organization row, and only a value that passes `src/lib/emailOrganization.ts` (a clean organization name: no person's name, email address, phone number or ID number). Cancellation, removal and every other email still carry none.

## 5. Session Hardening (Automatic Logoff)
- Both portals enforce the same 30-minute inactivity timeout: agency staff and interpreters are signed out after 30 minutes without activity (HIPAA automatic logoff). The limit and the helpers are in `src/lib/auth/idle.ts`.
- The server decides. The signed session token carries `lastActivityAt`; a token idle past the limit counts as signed out in the middleware, in `requireSession` / `requireRole` (so every Server Action refuses it), and in the root layout (nothing of the session reaches the page). A token with no timestamp counts as expired. A late "still here" ping never revives an expired session.
- The browser only warns and reports activity (`src/hooks/useIdleTimeout.ts`, mounted by `IdleTimeoutGuard` in both the agency and the interpreter workspace layouts): a non-dismissible warning with a countdown appears at 28 minutes, activity is reported to the server at most once a minute, and other tabs share activity so a busy tab keeps the others alive.
- An idle sign-out lands on the sign-in of the same portal (`/login/agency` or `/login/interpreter`) with `?reason=idle`, which shows the "signed out after 30 minutes of inactivity" notice, and remembers the page (same-site paths only) to return to.
- Each idle sign-out writes a `session_idle_timeout` audit row with identifiers only (user id, email, the limit), never a name, page or data. The public token pages (emailed links) are not logins and are governed by their own token expiry (section 3).

## 6. Subscriptions (Stripe)
- Interpreter Pro is off, and fails open, unless `PRO_ROLLOUT_AT` and the three `STRIPE_*` values are set. A missing table, row or read error never locks a paying interpreter out; only a clean read of "trial over, nothing paid" does.
- `POST /api/webhooks/stripe` is public and is authenticated only by the `Stripe-Signature` header, verified against the raw body with `STRIPE_WEBHOOK_SECRET`. It fails closed (500) when the secret is not set and answers a bad or missing signature with a bare 400.
- Each event id is claimed and the event applied in ONE transaction (`stripe_events`): a repeat does nothing, and a failure rolls the claim back so Stripe's retry applies. An event older than the one already applied is ignored (`stripe_event_at`), and the statement itself checks, so two events arriving together cannot both win.
- The interpreter is found by the stored `stripe_customer_id` only. The Stripe customer id is never taken from a request: Checkout and the billing portal read it from the signed-in interpreter's own row, and the interpreter id comes from the session.
- Card data never touches terpDESK: Stripe's own pages take it. No email is sent to Stripe from terpDESK (Checkout asks for it). Logs and audit rows carry event ids, types and statuses only: never a name, an email or card data.
- The `/upgrade` return address (`?status=success`) grants nothing: only the webhook makes an interpreter a subscriber.
