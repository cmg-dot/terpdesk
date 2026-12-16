# Platform Admin panel (`/platform`)

## Intent

The two platform owners need one place to see who uses terpDESK and whether the plumbing works: who is signed in, registered
interpreters against email-only roster profiles, Interpreter Pro subscriptions, and whether email intake and Stripe are healthy. It is for
operations and account support, never for reading jobs.

## Decided by the owner

- The panel lives at **`/platform`**, not `/admin`. `/admin/import` is the agency's bulk-import tool, and the middleware routes `/admin/*` to the agency sign-in.
- **It has its own frame**, independent of role. It works whether an owner signs in with an agency staff login, an interpreter login, or a dedicated one.
- **The gate:** a `PLATFORM_ADMIN_EMAILS` allowlist (comma-separated) checked against the login's **current email in the database**.
  - Everyone else gets `notFound()` (404): signed out, idle past the limit, or signed in but not listed.
  - `/platform` stays out of the agency role routing, so it never redirects to a sign-in page that would reveal it exists.
  - **Built-in change (my call, after verification):** a guard inside a layout runs after Next has started streaming the response.
    Outsiders therefore got the not-found page with a **200** status, and the page title "Platform" leaked. The middleware now adds a
    first gate that can only produce a 404, never a redirect:
    - Anyone without an active session whose cookie email is on the list is rewritten to a path that does not exist, so they get the
      app's real 404, status 404, with the generic title.
    - The database check in the layout, its `generateMetadata` and the page stays the authority.
    - The one case that passes the first gate and fails the second is a cookie whose email is listed but whose login's current email is
      not. It shows the not-found page with no title and no panel content.
- **2-step:** no extra requirement.
  - 2-step is on for a login exactly when it has a confirmed `user_mfa_devices` row, and sign-in already demands the code for those logins.
  - So the panel cannot lock either owner out.
- **Audit:** every `/platform` view is written to `audit_logs` (`platform_viewed`, with the tab and filter only).
- **Zero PHI:** no `requests.data`, no inbox subjects or bodies, no notes, no client names, no SRNs. Senders are shown by domain only.
- **Migration `0025_platform_admin.sql`**, additive and idempotent:
  - `user_presence (user_id pk -> users on delete cascade, last_seen_at timestamptz)`;
  - `stripe_events.event_type text` (nullable).
- **Presence:** written from the existing "still here" ping (at most once a minute while active), throttled to **at most once every 5 minutes** per session, plus once at sign-in.
- **Layout:**
  - a KPI strip: Online now, Active 24h, Interpreter logins, Email-only, Pro · trial, Last inbound email;
  - three tabs: **Accounts** (All · Registered · Email-only · Agency staff), **Subscriptions** and **System health**.
- **Look:** light and dark through the existing tokens and the generated dark sheet. No em dashes.
- **Rollout:** built on `feat/platform-admin`, verified locally, held before any live migration or push to `main`.

## Approaches considered

1. **`/platform`, guard in the page, own frame (chosen).** No collision with the agency tool, and a uniform 404 for everyone not listed.
2. **Reuse `/admin` and move the bulk import.** It breaks existing links, and the middleware would still redirect signed-out visitors to sign-in.
3. **A separate admin role.** It needs a migration on `users` and changes to every role check, for two people.

## Builder's calls (mine)

- **Online now** is seen in the last 5 minutes. "Active" in the account list means seen in the last 15 minutes. Older times use the bell's relative format.
- **Last sign-in** comes from `audit_logs` `login_success`, which is already indexed.
- **Account kinds:**
  - **Registered** is a `users` row with role `interpreter`.
  - **Email-only** is an `interpreters` row with no `user_id`.
  - **Agency staff** is role `agency`.
- **Jobs per interpreter** are counts only: offers received and booked (accepted).
- **Pro label:**
  - trialing → Trial;
  - active → Pro (Cancelling when `cancel_at_period_end`);
  - past_due → Past due;
  - anything else that has a row → Ended;
  - no row → Free.
- **Before the migration lands, nothing breaks:**
  - the presence write is best effort and skips a missing table silently;
  - the event type is written by a separate best-effort UPDATE after the webhook's own transaction commits, so a missing column never fails a webhook.
- **The panel reads, it doesn't act:** no support actions in this MVP.
- **System health shows only what is recorded:**
  - inbound email by outcome and kind (24h and 7d), sender domains, the last email;
  - state notices, including unverified senders;
  - the last Stripe event and event types.

  Scheduled jobs and intake crashes are not recorded in the database, so they are not shown.
- **Small tables** (hundreds of rows) are loaded whole on the server and filtered by URL parameters, so the tabs work without JavaScript.

## Non-goals

Editing accounts, impersonation, refunds, reading job content, scheduled-job monitoring.
