# Cutover runbook: slices E to H (migrations 0014 to 0020)

Everything here is an owner action on **production** (database `postgres`) and waits for the owner's go-ahead at each stop. The code is on branch `cutover/slices-g-h`. The agreed join code is not written in this repository: the owner has it, and it is passed as `<CODE>` below.

Decisions already made: `EMAIL_SILENT_MODE` may stay `true` (it mutes the system's own mail: offers, reminders, timesheet links) because sign-up, password reset and security notices are account mail and are always sent; sign-up mail uses the existing sender (`EMAIL_ACCOUNT_FROM_ADDRESS` unset); the agency join code is chosen by the owner and lasts 365 days.

## 0. Before anything
1. Kari and Josie have seen the heads-up: the old code `north123` stops working at deploy.
2. Vercel, Production environment (names with `npx vercel env ls production`, values in the dashboard; never `env pull`):
   - `EMAIL_SILENT_MODE` may be `true` (account mail still goes out); `AWS_ENDPOINT_URL` and `AWS_ENDPOINT_URL_SES` **absent**; `NEXT_PUBLIC_DEMO_MODE` not `true`.
   - `NEXT_PUBLIC_APP_URL` / `NEXTAUTH_URL` are the production address; `NEXTAUTH_SECRET` unchanged; `AWS_REGION` and the AWS keys set.
   - Optional: `SIGNUP_DAILY_CAP=50` for the first week (default 200).
   - If a proxy such as Cloudflare sits in front, the client IP header must still reach the app (the sign-up limit is per IP).
3. SES (AWS CloudShell): `aws sesv2 get-account --region us-west-2 --query "{production:ProductionAccessEnabled,sending:SendingEnabled,status:EnforcementStatus,quota:SendQuota}"` must show production access and `HEALTHY`, and the sender identity verified.
4. Snapshot (CloudShell): `aws rds create-db-snapshot --db-instance-identifier <id> --db-snapshot-identifier terpdesk-pre-0014-0020 --region <region>`, then `aws rds wait db-snapshot-available ...`. (The demo database is on the same server.)

## 1. Migrations
```powershell
npx tsx scripts/cutover-0014-0020.mjs preflight postgres     # read only: prerequisites present, new tables absent, no duplicate emails
npx tsx scripts/cutover-0014-0020.mjs apply postgres --yes   # 0014 to 0020 in order, each in its own transaction
npx tsx scripts/cutover-0014-0020.mjs verify postgres        # must match `verify terpdesk_demo` line for line
```
If a file fails, the earlier ones stay; fix and run `apply` again (all are idempotent). Applying `0014` to `0018` switches on My work, glossary, calendar feed, CEUs and expenses for production interpreters as soon as their tables exist (those slices are already deployed).

## 2. The join code (after `0019`, before the deploy)
```powershell
npx tsx scripts/seed-join-code.ts postgres <CODE>         # dry run: prints what it would do, writes nothing
npx tsx scripts/seed-join-code.ts postgres <CODE> --yes
```
Running it again changes nothing (or renews the code in its last 30 days). It never replaces a code staff already made unless `--replace` is given. Without this step, staff make a code on Interpreters, Join requests.

## 3. Deploy
```powershell
git switch main
git merge --ff-only cutover/slices-g-h
$env:EMAIL_SILENT_MODE='true'; $env:DATABASE_URL='postgres://nobody:none@127.0.0.1:1/none'; $env:NEXTAUTH_SECRET='test-secret'
npm test; npx tsc --noEmit; npm run lint
Remove-Item Env:EMAIL_SILENT_MODE, Env:DATABASE_URL, Env:NEXTAUTH_SECRET
git push origin main      # may deploy to production automatically
```

## 4. Smoke tests
1. `/register` lands on the new sign-up page; `/signup/interpreter` shows the form (not "not available").
2. Sign up with an address of yours that **already has an account**: "You already have a terpDESK account" should arrive. A success screen alone proves nothing: a failed send gives the same answer, so check the logs for `[signup send]`.
3. Agency sign-in with two-step, interpreter sign-in, password reset.
4. Interpreters, Join requests: the card shows the active code ending and its expiry. An interpreter test account joins with the code typed in lower case and appears as pending.
5. Calendar: "Share your open times" makes a link; open it signed out; revoke it. Weekly hours show day names on a wide screen.
6. Staffing on a request loads quickly. `npm run report:unrostered` (read only) lists old open sign-ups on no roster.

## Rollback
| Problem | Action |
|---|---|
| Sign-up only | `npx tsx scripts/cutover-0014-0020.mjs signup-off postgres --yes` (undo with `signup-on`); the page says "not available yet" |
| Join code leaked | "Turn off" on the join code card |
| App broken | Vercel Instant Rollback to the previous deployment, then `git revert -m 1 <merge-sha>` and push |
| New tables | Leave them: they only add tables, and older code ignores them |
| Data damaged | Restore the snapshot to a **new** instance (later writes are not in it) |

A code rollback brings back the open `/register` and `north123`. Accounts created, claims confirmed and passwords changed since the deploy stay.
