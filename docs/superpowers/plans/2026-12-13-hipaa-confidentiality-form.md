# Confidentiality agreement (Batch 3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A six-monthly HIPAA/HCA confidentiality agreement: staff publish the text, interpreters read and sign it in terpDESK, the signatures can never be changed, the roster shows Signed, Due or Overdue, and a daily email reminds whoever is due.

**Architecture:**
- Migration `0024` (three tables plus a refuse trigger).
- A Drizzle schema file kept out of `schema.ts`.
- A pure rules module `src/lib/confidentiality/rules.ts`.
- A store, server actions, an email builder and a cron route.
- UI: the interpreter page and Home card, and the staff Settings card and roster badge.

**Tech Stack:** Next.js 14.2, Drizzle, Postgres, zod, node:crypto, `node:test` with the harness and `renderToStaticMarkup`. A live trigger test runs on local Postgres only.

**Spec:** `docs/superpowers/specs/2026-12-13-hipaa-confidentiality-form-design.md`

## Global Constraints

- `0024` is additive and idempotent, and is never applied to production in this work.
- The live trigger test refuses any host but localhost and is skipped unless `TERPDESK_LOCAL_PG_ADMIN` is set.
- **Exact copy:**
  - the period labels "January to June 2027" and "July to December 2027";
  - the badges "Signed", "Agreement due" and "Agreement overdue";
  - the buttons "Review and sign", "Sign agreement" and "Mark as read".
- No em dashes in new copy.
- `GRACE_DAYS = 14` and the zone is `America/Los_Angeles`.
- **Gates:** tsc, lint and `npm test` green. New files under 300 lines, no `any`.
- **Emails** go only through `sendEmail` with `checkRecipient`. Logs hold counts only.

## Review Focus

1. **Period edges:** Dec 31 23:30 PT is H2; Jan 1 00:10 PT is the next H1; Jun 30 and Jul 1 likewise.
2. **A `next_cycle` version published mid-period** must not turn signed people into Due now, while an `immediate` one must.
3. **Signing a version that is no longer in force** (the page was left open across a publish), or with a wrong hash, is refused and nothing is written.
4. **A database without `0024`:** every page still loads and the cron answers zero.
5. **A muted interpreter:** no claim row is written and no email goes out; a failed send releases the claim.

---

### Task 1: Migration 0024 and its schema

**Files:**
- Create:
  - `src/db/migrations/manual/0024_confidentiality_forms.sql`;
  - `src/db/confidentialitySchema.ts`.
- Tests: `tests/confidentiality/migration.test.ts` (static) and `tests/confidentiality/triggerLive.test.ts` (live, local only).

**Interfaces (Produces):** the tables below and the Drizzle tables `confidentialityFormVersions`, `confidentialityFormSignatures` and `confidentialityReminders`.

**`confidentiality_form_versions`:**
- `id`, `agency_id text`, `title varchar(200)` (3+ characters), `body text` (20 to 50000);
- `text_sha256 char(64)` (hex check), `effect varchar(12)` (`next_cycle`|`immediate`), `effective_period char(7)` (`^\d{4}-H[12]$`);
- `published_by uuid REFERENCES users ON DELETE SET NULL`, `published_by_name varchar(200)`, `published_at timestamptz DEFAULT now()`.
- Index on `(agency_id, published_at)`.

**`confidentiality_form_signatures`:**
- `id`, `agency_id text`, `interpreter_id uuid REFERENCES interpreters` (no cascade), `form_version_id uuid REFERENCES versions`;
- `period_key char(7)`, `text_sha256 char(64)`, `typed_name varchar(120)` (2+ characters), `agreed_at timestamptz DEFAULT now()`;
- `ip_address varchar(64) DEFAULT ''`, `user_agent varchar(400) DEFAULT ''`;
- `UNIQUE(interpreter_id, period_key, form_version_id)`, plus an index on `(agency_id, period_key)`.

**`confidentiality_reminders`:**
- `interpreter_id` (cascade), `period_key`, `form_version_id`, `sent_at`;
- primary key on the three ids.

**Trigger:** `refuse_confidentiality_change()` raises an exception. Triggers `BEFORE UPDATE OR DELETE` on versions and signatures, each created only when missing.

- [ ] **Step 1:** Write the static test, in the style of `tests/signoffs/migration.test.ts`:
  - additive: no DROP or ALTER; every CREATE is IF NOT EXISTS;
  - exactly three tables;
  - two guarded triggers covering UPDATE OR DELETE;
  - the unique key;
  - the checks;
  - every column named in the SQL and in the schema;
  - the header says it is never applied to production unasked.

  Write the live test (skipped without `TERPDESK_LOCAL_PG_ADMIN`, localhost only). It:
  - creates `terpdesk_cf_trigger_test` from `terpdesk_shots`;
  - applies `0024` twice;
  - inserts a version and a signature;
  - expects UPDATE and DELETE on both to fail with "cannot be changed", and a duplicate signature to fail as unique;
  - drops the database in `after`.
- [ ] **Step 2:** Run both. Expected: FAIL (no file).
- [ ] **Step 3:** Write the SQL and the schema.
- [ ] **Step 4:** Run both, the live one with `TERPDESK_LOCAL_PG_ADMIN=postgresql://postgres:657823@localhost:5432/postgres`. Expected: PASS. Commit.

### Task 2: Pure rules

**Files:**
- Create `src/lib/confidentiality/rules.ts` and `src/lib/confidentiality/hash.ts` (node:crypto, server only).
- Test: `tests/confidentiality/rules.test.ts`.

**Interfaces (Produces):**
- `type PeriodKey = string`
- `CONFIDENTIALITY_ZONE = "America/Los_Angeles"`
- `GRACE_DAYS = 14`
- `periodKeyFor(at: Date): PeriodKey`
- `periodStart(key): Date`
- `nextPeriod(key): PeriodKey`
- `periodLabel(key): string` ("January to June 2027")
- `type FormEffect = "next_cycle" | "immediate"`
- `effectivePeriodFor(effect, publishedAt: Date, hasEarlier: boolean): PeriodKey`
- `interface VersionFacts { id; effectivePeriod; publishedAt: Date }`
- `versionInForce<T extends VersionFacts>(versions: readonly T[], key): T | null`
- `type ConfidentialityStatus = "signed" | "due" | "overdue"`
- `statusFor({ now, version: VersionFacts | null, signatures: readonly { formVersionId; periodKey }[], rosterSince: Date }): ConfidentialityStatus | null`
- `agreementText(title, body): string` (line endings normalised)
- `hash.ts`: `agreementSha256(title, body): string`

- [ ] **Step 1:** Write failing tests:
  - **Period edges** (Review Focus 1).
  - **Labels.**
  - **`effectivePeriodFor`:** the first version gives the current period; `next_cycle` gives the next one; `immediate` gives the current one.
  - **`versionInForce`:** an H1 publish with `next_cycle` leaves the older version in force in H1 and the new one in H2.
  - **`statusFor`:**
    - Signed on the version in force;
    - Due inside 14 days;
    - Overdue after;
    - grace counted from a late roster join and from a mid-period immediate publish;
    - a signature on an older version doesn't count once an immediate version is in force;
    - null with no version.
  - **`agreementSha256`:** stable across `\r\n` and `\n`, 64 hex characters.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. PASS. Commit.

### Task 3: Store and server actions

**Files:**
- Create `src/lib/confidentiality/store.ts` and `src/app/actions/confidentiality.ts`.
- Test: `tests/confidentiality/actions.test.ts` (harness).

**Interfaces (Produces):**
- `store.ts`:
  - `loadVersions(agencyId)` returns versions, newest first;
  - `loadSignatures(agencyId, periodKey, interpreterIds?)`;
  - `loadRosterForConfidentiality(agencyId)` returns `{ interpreterId, name, userId, email, since }[]`, approved and active only;
  - `rosterConfidentiality(agencyId, now?)` returns `Map<interpreterId, ConfidentialityStatus>` (only interpreters with a login);
  - each returns empty when the tables are missing (`isMissingTable`).
- `actions/confidentiality.ts` ("use server"):
  - `getMyConfidentiality()` returns `{ setUp: boolean; status: ConfidentialityStatus | null; periodKey; periodLabel; version: { id; title; body; textSha256 } | null; signedAt: string | null }`;
  - `signConfidentiality(input: { versionId; textSha256; typedName; agreed: true })` returns `{ success: true; signedAt } | { success: false; error }`;
  - `getConfidentialityAdmin()` returns `{ setUp; current: { title; body; publishedAt; publishedByName; effectivePeriodLabel } | null; template: { title; body } }`;
  - `publishConfidentialityForm(input: { title; body; effect: FormEffect })` returns `{ success: true } | { success: false; error }`.
- `signConfidentiality` records the IP from `x-forwarded-for` (the first value, 64 characters at most) and the user agent (400 at most), then runs `notifyAgencyAdmins` and `writeAuditLog`.
- `publishConfidentialityForm` runs `writeAuditLog`.

- [ ] **Step 1:** Write failing harness tests:
  - **Signing:**
    - only a signed-in interpreter can sign;
    - a not-ticked "I agree" or a one-letter name is refused;
    - a version not in force or a hash mismatch is refused with no insert;
    - a good signature inserts the right fields (agency, interpreter, version, period, hash, trimmed name, IP, user agent) and notifies staff.
  - **Publishing:**
    - only staff can publish;
    - the first version gets the current period;
    - `next_cycle` after an earlier one gets the next period, and `immediate` the current one;
    - the hash is stored.
  - **A missing table:** `getMyConfidentiality` gives `setUp: false` and no throw.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. PASS. Commit.

### Task 4: Reminder email and daily cron

**Files:**
- Create `src/lib/confidentiality/email.ts` and `src/app/api/cron/confidentiality-reminders/route.ts`.
- Modify `vercel.json` (add `{"path":"/api/cron/confidentiality-reminders","schedule":"0 17 * * *"}`).
- Test: `tests/confidentiality/cron.test.ts`.

**Interfaces:**
- `buildConfidentialityReminderEmail({ name, periodLabel, url, overdue }): { subject; html; text }`.
- `GET` returns `{ success, due, sent, held, failed }`.

- [ ] **Step 1:** Write failing tests (mock `@/lib/timesheetEmail` and `@/lib/emailGate`, harness rows):
  - **The email:** the subject; the period; the button text and URL; no agreement body; no em dash.
  - **The cron:**
    - unauthorised gives 401;
    - no version gives zero;
    - a Due interpreter with a login gets one email and one claim row;
    - a muted one gets no insert;
    - a failed send deletes the claim;
    - a signed one gets nothing;
    - the schedule is in `vercel.json`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. PASS. Commit.

### Task 5: Interpreter page and Home card

**Files:**
- Create:
  - `src/app/(interpreter)/confidentiality/page.tsx`;
  - `src/components/confidentiality/AgreementSignForm.tsx`;
  - `src/components/confidentiality/ConfidentialityDueCard.tsx`;
  - `src/lib/confidentiality/readState.ts` (pure: `scrolledToEnd({ scrollTop, clientHeight, scrollHeight })`).
- Modify:
  - `src/lib/auth/routes.ts` and `src/middleware.ts` (add `/confidentiality`);
  - `src/app/(interpreter)/interpreter-home/page.tsx`.
- Test: `tests/confidentiality/interpreterUi.test.ts`.

- [ ] **Step 1:** Write failing static tests:
  - **The sign form** (given a version) renders:
    - a region with an `aria-label` of the title and `tabIndex=0`;
    - the "Mark as read" button;
    - a labelled "Full name" input;
    - an "I agree" checkbox that is disabled at first;
    - "Sign agreement".
  - **`scrolledToEnd`:** true within 8px of the end and when the content fits.
  - **The due card:** shows "Review and sign" linking to `/confidentiality` for due and overdue, and renders nothing for signed or null.
  - **The routes:** `/confidentiality` is interpreter-only.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. PASS. Commit.

### Task 6: Staff Settings card and roster badge

**Files:**
- Create `src/components/settings/ConfidentialityAgreementCard.tsx` and `src/components/interpreters/ConfidentialityBadge.tsx`.
- Modify:
  - `src/app/(dashboard)/settings/page.tsx`;
  - `src/app/(dashboard)/interpreters/page.tsx` (`quietly("confidentiality", …)` and `confidentiality` on each row);
  - `src/components/interpreters/RosterTab.tsx` (`RosterItem.confidentiality?: ConfidentialityStatus | null`).
- Test: `tests/confidentiality/staffUi.test.ts`.

- [ ] **Step 1:** Write failing static tests:
  - **The badge:** "Signed", "Agreement due" and "Agreement overdue", with text and colour; nothing for null.
  - **The card form** (exported as `AgreementPublishForm`, given an initial title and body) renders:
    - labelled Title and Agreement text fields;
    - an unticked "Require immediate re-signature" box;
    - a "Publish" button.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. PASS. Run tsc, lint and `npm test`. Commit.

### Task 7: Browser pass (1280 and 390)

Throwaway copy `terpdesk_cf_e2e` from `terpdesk_shots` with `0024` applied; production untouched. Run `next dev` with an isolated env.

- **Staff:** publish the placeholder text. The roster shows "Agreement due" for Morgan and Jordan.
- **Interpreter Morgan:**
  - Home shows the due card;
  - `/confidentiality` keeps "I agree" disabled until scrolled, or until "Mark as read";
  - signing works, and the page shows Signed.
- **Staff again:** the bell has the notice, and the roster shows "Signed".
- **Republish:** an `immediate` republish turns Morgan back to Due.
- **Both widths:** no sideways scroll at 390, and the sign form's tap targets are at least 44px.
- **Teardown:** drop the database and stop the server.
