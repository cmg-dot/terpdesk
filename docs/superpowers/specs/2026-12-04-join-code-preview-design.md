# Join-code preview and pending requests: design

Date: 2026-12-04. Branch `feat/join-code-preview` (off `main` at `d23beff`). Scope and answers confirmed by the owner the same day.

## Intent

An interpreter who types an agency join code on `/agencies` sees which agency it belongs to, and what that agency can and cannot see, *before* anything is sent. After sending, the request stays visible near the top of the page as "Waiting for approval" until the agency decides. Today the code is sent blind and the result is a small "Requests you have sent" card at the bottom.

## Decisions (the owner's)

1. **Option A: `/agencies` only.** No change to `/signup/interpreter`: sign-up has no code field, and the emailed-link flow stays as it is. No migration.
2. **The preview shows the agency name plus one line:** "Your personal jobs, expenses, CEUs and glossary stay private and are never shared with the agency."
3. **Fix the `revoked` bug.** `agencies/page.tsx` maps every non-approved, non-rejected connection to "Pending", so an interpreter an agency removed sees that agency listed as pending.
4. **Move the requests card near the top** (above "Connect with an agency"): "Waiting for approval" and "Declined".

## Goals, non-goals, anti-goals

- Goal: one extra step ("Check code") whose answer is exactly what the send step will do.
- Non-goal: a public preview, a preview at sign-up, a new table, or any new limit. Anti-goal: a preview that lets someone learn more about a code than sending it would.

## Constraints (`security.md` section 3, join codes)

- A staff-chosen code is guessable, so the only defence is the per-login wrong-try limit (5 in 15 minutes, counted in `audit_logs` as `join_code_failed`, never the code). **The preview must count against that same limit, through the same function**, or it becomes a free guessing oracle. A valid code costs nothing, as with sending.
- The code travels only in a Server Action body, never a URL, log line or audit row.
- The preview is advisory. Sending re-checks the code, so a code revoked or expired in between is refused at send. Nothing is granted by knowing a code; approval by agency staff is the state lock.
- Reveal no more than sending does: the agency name, and the interpreter's own connection status with that agency. Never counts, roster or staff names.

## Approaches considered

- **A (chosen): preview on `/agencies`**, signed in, reusing the per-login limit and `resolveCode`. Small, no migration.
- B: also on sign-up. Needs a public per-IP limiter (a weaker defence than per-login for a guessable code), a stored code on `interpreter_signups`, a re-check at confirmation and the request created inside `completeSignup`. Declined for now; a separate slice if Josie wants it.

## Behaviour

**Check code** (new Server Action `previewAgencyConnection`): same sign-in guard as sending, same normalization and same wrong-try counting. Returns the agency's name and the interpreter's status with it:

| Status with that agency | Preview says | Send button |
|---|---|---|
| none | name and privacy line | "Send request" |
| revoked | "You were removed from this agency earlier. Sending a request asks them again." | "Send request" |
| pending | "You already have a request waiting for approval." | none |
| approved | "You are already connected to this agency." | none |
| rejected | "This agency declined your earlier request. Contact the agency if this is a mistake." | none |

Wrong code: the same message as today ("That code is not valid. Ask the agency for a current one."). Too many wrong tries: the same lock message. A database without migration 0019: "Joining with a code is not available yet" and no try is counted.

**Editing the code** after a preview clears the preview, so "Send request" can never go with a name that belongs to a different code.

**Requests card** (my call: hidden while empty, since an empty card at the top is noise): one row per connection that is `pending` ("Waiting for approval") or `rejected` ("Declined"). Approved shows under "Connected"; revoked shows nowhere (the agency removed the interpreter; asking again reopens it as pending).

**Agency name**: the workspace has one agency and no agency table. The server returns `DEFAULT_AGENCY_NAME` for `DEFAULT_AGENCY_ID` and "this agency" for any other id.

## Left to the builder

File split and styling (the page is 247 lines, so the new cards are components), copy punctuation (no em-dashes), and test layout.
