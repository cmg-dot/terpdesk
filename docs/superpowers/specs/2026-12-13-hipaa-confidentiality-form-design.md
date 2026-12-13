# Recurring HIPAA / HCA confidentiality agreement (Phase 41, Batch 3): design

**Date:** 2026-12-13. **Size:** a project: one manual migration (`0024`), a pure rule module, server actions, a daily cron, an interpreter page and two admin surfaces. Owner decisions are marked; the rest is my call.

## Why

Josie has every interpreter re-sign a confidentiality agreement (HIPAA, and the state's HCA terms) every six months, today on paper or PDF. terpDESK should hold the text, ask on January 1 and July 1, let interpreters sign in the app, keep an audit trail nobody can edit, and show staff who is signed.

## Periods (owner)

- **Two periods a year:** `YYYY-H1` runs Jan 1 to Jun 30 and `YYYY-H2` runs Jul 1 to Dec 31.
- **The clock:** the agency's own zone (`America/Los_Angeles`, as elsewhere), so a period turns at Pacific midnight.

## Versions (owner)

- **Publishing:** staff publish a title and body. Each publish is a new row in `confidentiality_form_versions`, never edited or deleted (a database trigger refuses both, as in `0023`).
- **What each version stores:**
  - the agency, title and body;
  - the SHA-256 of the exact text (`title + "\n\n" + body`, with line endings normalised to `\n`);
  - `effect`, the effective period, the publisher's login id and name, and the time.
- **`effect`:**
  - **`next_cycle` (the default):** the new text starts at the next period. Signatures already given this period still count.
  - **`immediate`** (the "Require immediate re-signature" box): it applies to the current period at once, so everyone must sign it again.
  - **The very first version** always applies to the current period.
- **The version in force for a period** is the newest one whose effective period is that period or earlier.

## Signatures (owner)

- **Storage:** `confidentiality_form_signatures` is insert-only. A trigger refuses UPDATE and DELETE.
- **Each row holds:**
  - `agency_id`, `interpreter_id` and `form_version_id`;
  - `period_key`;
  - `text_sha256`, a copy of the version's;
  - `typed_name` (2 to 120 characters);
  - `agreed_at`, the server's time;
  - `ip_address` and `user_agent`, trimmed.
- **One signature** per interpreter, period and version (unique). Signing twice does nothing.
- **The server checks** that the version is the one in force now and that the hash it was shown matches the stored one. It refuses anything else ("The agreement changed. Reload to read the current version.").

## Status (owner: status only, never blocks offers or acceptance)

- **Who it applies to:** each approved, active roster interpreter, for the current period:
  - **Signed:** a signature for this period on the version in force.
  - **Due:** not signed, within the 14-day grace.
  - **Overdue:** not signed, more than 14 days after the latest of:
    - the period start;
    - the interpreter joining the roster (`agency_interpreters.created_at`);
    - the version's publish time.
  - **None:** no version has been published, so no badge.
- **Shadow profiles (no login)** can't sign in the app. They get no badge and no reminder. My call: the roster already marks them "Shadow / External".
- **New approvals (owner):** status is computed, so an interpreter approved today is Due today. The daily cron emails them within a day.

## Reminder email (owner: gated)

- **The cron:** daily at 17:00 UTC (`/api/cron/confidentiality-reminders`), authorised with `CRON_SECRET`.
- **Who it emails:** every Due or Overdue interpreter with a login, once per interpreter, period and version (a new `immediate` version asks again).
- **Order of steps:**
  1. pre-check silent mode and `checkRecipient` (so a muted interpreter costs no writes);
  2. claim a row in `confidentiality_reminders` with INSERT ... ON CONFLICT DO NOTHING;
  3. send with `sendEmail`;
  4. remove the claim unless the send returned "sent".
- **Run limits:** at most 50 sends per run. Logs hold counts only.
- **The email:**
  - **Subject:** "Confidentiality agreement to sign - terpDESK".
  - **Body:** the period ("January to June 2027") and a "Review and sign" button to `/confidentiality`.
  - **Never** the agreement text, and no em dashes.

## Interpreter (owner)

- **Home:** a "Confidentiality agreement due" (or "overdue") card linking to `/confidentiality`, shown only when Due or Overdue.
- **`/confidentiality`, a plain page with no modal:**
  - **The agreement:** a focusable scroll region, `role="region"`, labelled with the agreement's title.
  - **"I agree"** unlocks when the region has been scrolled to its end, or at once if it fits without scrolling.
  - **Screen reader fallback:** a "Mark as read" button inside the region, after the text, which a screen reader reaches at the end.
  - **The form:** a visible "Full name" label, the "I agree" checkbox, then "Sign agreement".
  - **On a failed save,** what was typed and ticked stays, with the error in an alert.
  - **Once signed,** the page says when and for which period, with no form.

## Staff (owner)

- **Settings, "Confidentiality agreement" card:**
  - shows the version in force (title, who published it and when, the period it applies to);
  - a form with the title, the body (prefilled with the current text, or a placeholder template until Josie pastes hers), "Require immediate re-signature", and a two-step publish.
- **On signing:** every staff login gets a bell notice: "<Name> signed the confidentiality agreement for January to June 2027." My call: no staff email (staff email is limited by `EMAIL_ALLOWLIST`).
- **Roster:** each card shows a "Signed", "Agreement due" or "Agreement overdue" badge.

## Without the migration

Every read treats a missing table (Postgres `42P01`) as "not set up":
- no badge, no card;
- the Settings card says the agreement isn't set up on this database yet;
- the cron does nothing.

Production isn't touched until the owner asks for `0024`.

## Non-goals

- No blocking of offers.
- No PDF and no drawn signature.
- No per-interpreter custom text.
- No signature export.
- No change to approval or deletion.

## Approaches considered

- **Status computed from rows (picked):** nothing to keep in step when a version, roster row or period changes.
- **A stored "due" table filled by the cron:** another source of truth, and it goes stale between runs.
