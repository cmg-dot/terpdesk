# Roster access: agency email changes, non-state rates on the roster, invitations on add: design

Date: 2026-12-09. Branch `feat/roster-access` (off `main` at `8d9771f`). Josie Owen's three priority requests for the agency roster (Phase 39); decisions confirmed by the owner the same day.

## Intent

Agency staff manage interpreters under `/interpreters`. Three things slow them down: they cannot move an interpreter onto an agency work email once that interpreter has a sign-in; the non-state hourly rate is only visible on each interpreter's own page; and someone they add gets no way into the portal until they find the join code and ask. Fix all three without giving the agency power over an interpreter's private account.

## Goals, non-goals, anti-goals

- Goals: (1) agency staff can move any roster interpreter to a new email: directly for a shadow profile (as today), through a two-step consented change for a registered one; (2) the non-state hourly rate is shown and edited inline on every roster card, agency-only, saving that one rate; (3) adding one interpreter emails them an invitation to set a password, and each unconfirmed shadow profile has a "Resend invite" action.
- Non-goals: state ODHH bracket rates (deferred to the billing session); per-agency rates (one agency today); inviting existing logins to the roster; a bulk "invite everyone"; interpreter self-service email change; a new migration.
- Anti-goals: an agency able to take over an interpreter's login (it holds CEUs, personal invoices and mileage that are private to the interpreter); a screen or message that reveals whether an address has a terpDESK account; mail to the ~174 existing shadow members without a deliberate click per person; any write to `terpdesk_demo` or production.

## Constraints

- Drizzle on Postgres, NextAuth credentials (no Supabase, no RLS): authorization is `requireRole("agency")` plus `DEFAULT_AGENCY_ID` roster scoping in every server action, as the existing roster actions do.
- No migration: tokens live in `verification_tokens` (prefixed identifiers, as password reset does) and invitations reuse `interpreter_signups` (0019). `0021` and `0022` are unrelated and stay pending.
- Account mail outside production is logged, never sent (the existing convention); audit details never carry an email address or a rate's owner name beyond the interpreter id.
- Copy rules: plain words, no em dash, no "instant", no dollar amounts in emails.

## Approaches considered (decided)

- Registered email change. **Chosen: two hops.** The agency requests; a link goes to the interpreter's current sign-in address to approve; approving sends a second link to the new address; confirming changes `users.email` and `interpreters.email` in one transaction, ends every session, and notifies the old address. Rejected: a direct agency change (account takeover by the agency), approval from the old address only (a typo in the new address locks the person out), shadow-only with self-service later (does not meet the need).
- Existing logins. **Chosen: keep the join code.** Adding an address that already has a terpDESK profile is refused with a message that does not say whether an account exists; an invitation to an address that has a login (but no profile) sends the existing "you already have an account" email, and the agency sees the same "Invitation sent" either way.
- Invitations. **Chosen: reuse the verified sign-up.** An invitation is an `interpreter_signups` row with a 7-day link to the existing confirm page, which already creates the login, links the shadow profile and tells the agency. Sent once when a single interpreter is added (never for `.invalid` placeholders), and again only through a per-row "Resend invite". Rejected: creating the login at add time (a typo hands a stranger the account).
- Rates. **Chosen: a field on each roster card** (the roster is a card list) with an inline edit that saves only `non_state_rate`. State and King County stay on the interpreter page's rates card.

## Behaviour details the builder must keep

- Two-hop tokens: `email-change-approve:<userId>:<newEmail>` (72 hours) and `email-change-confirm:<userId>:<newEmail>` (24 hours). One pending change per interpreter: a new request deletes every earlier one. Opening a link changes nothing; only the button (a POST) spends it. The new address is checked free at request, at approval and again inside the confirming transaction.
- Confirming also removes reset and claim links for the old address, and records `password_reset_completed` for the new address (sign-in lockout counts from it, as after sign-up).
- Editing a shadow profile's email deletes pending invitation rows for the old address, so a link sent to a mistyped address stops working.
- Invitations: 2-minute cooldown and 5 a day per interpreter (counted from the audit log); the invite email names the agency (from configuration, never typed text).
- The non-state rate save writes only that column (or creates the profile row with only that rate), is refused for anyone not on the approved roster, and is audited like the existing rates save.

## Left to the builder

Component layout and classes, exact helper names inside files, test file splits.
