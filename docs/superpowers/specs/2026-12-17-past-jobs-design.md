# Batch 3: Recording past jobs (Josie's item 6)

**Status:** approved by the owner 2026-12-17 with these rules. No migration.

## Rules (owner)
- No emails on backfill: recording who worked a job that has started or ended sends no offer email and no booking confirmation.
- A staff-only "Record past booking" path books an interpreter onto a past job (active roster, one person per job, a filled position
  refused), so hours, billing and state records can be entered.
- Staff may edit a past job's details and enter hours. Every backfill and past edit gets an audit row (ids and counts only) and an
  activity line.
- Auto-book and offers stay blocked on past jobs; only the explicit backfill path bypasses the past-time lock.

## How
- `bookInterpreterDirectly` takes `past`: it then books ONLY a job that has started or ended ("hasn't started yet ... use Directly assign"
  otherwise). Offers (`createOffer`), Directly assign and Auto-book never pass it, so their past-time refusal is unchanged.
- `bookWithAnnouncements` mode `past` (`app/actions/recordPastBooking.ts`): audit `past_job_backfilled`, activity "Recorded as worked (past
  job)", no booking confirmation (`email: "not_sent"`), and a bell-only notice "A past job was added to your record" so the interpreter
  can report hours. No schedule banner.
- The staffing panel shows the same Directly assign panel in `mode="past"` on an open position once the job has started.
- `getRequestEditLock` no longer locks a booked job that has started; it reports `past`. A live offer still locks. Both edit actions, on a
  past job: no message to interpreters, no "Updated" flag, no booked-time conflict check (it is a record fix), and `announceEdit(past)`
  writes the change lines plus audit `past_job_edited` (`changes=N; staffSections=M`) and emails or notifies nobody.
- Both request pages: a note says the job is past and editable for the record, the message-to-interpreter box is hidden, and the time
  zone and program stay locked while someone is booked.

## Builder's calls
- The bell notice to the interpreter on a backfill is in-app only (the owner's rule is about emails), so they know to report hours.
- Hours entry itself needed no change: once someone is booked, the existing hours flows apply to past jobs.
