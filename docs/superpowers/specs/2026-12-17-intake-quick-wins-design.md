# Batch 1: intake quick wins (Josie's items 1, 2, 4, 5 and the format warning)

**Status:** approved by the owner 2026-12-17. No migration. Part A (#202788452) was already fixed in `8712068`; the 7 recurring jobs
still saved in person are left for Josie to switch by hand.

## 1. Stop the interpreter's post-job hours reminder (Option a)
- `api/cron/odhh-reminders` also skips when `stateHoursReported` (`src/lib/odhhHoursReceived.ts`) says the state has the hours:
  - staff marked them received (`intake.odhhHoursReceived`), or
  - reports waiting on the job (`pendingVerifications`) plus Inbox hours reports with the job's SRN or id (`agency_inbox.outcome =
    'hours_report'`, counted by message) cover everyone booked.
- **Builder's call:** on a team job one report may be the teammate's, so reports must be at least the number of booked interpreters.
  Cost if wrong: a teammate is reminded once more than needed.
- Fallback: a staff-only "State hours received" switch in Staffing on booked state jobs (`setOdhhHoursReceived`).

## 2. ASL + CDI opens two positions
- `odhhTeam.ts`: "ASL and CDI", "ASL/CDI", "ASL + CDI", "CDI requested", "Deaf interpreter" read as 2 positions with the warning "ASL and
  CDI requested: check the team". A stated number still wins; "No CDI", "CDI not required" and the form's own "Deaf" / "Interpreter
  Gender" lines open nothing.

## 3. Format warning
- The parse warning reads "Format inferred as virtual" when the inferred format is virtual.

## 4. Travel time on Directly assign and Auto-book
- The interpreter's own question ("Does the interpreter need travel time?", hours and minutes), optional, shown only on jobs that ask it
  (ODHH in person or hybrid: `isTravelTimeEligible`; Auto-book is virtual-only, so it shows there on hybrid jobs only).
- Saved in the same offer columns as an interpreter's accept (`staffTravelColumns`), checked in the booking transaction.

## 5. Message everyone booked
- A box in Staffing sends one message to each booked interpreter (an `agency_message` row each), shown in their Questions and messages.
- Each is told in the app and by an email that never carries the message (`announceToBooked`, shared with the booking-notes notice,
  whose wording is unchanged). The text is never logged or audited.

## Known, not changed
- The request page scrolls sideways at 390px because of the booked row in `BookedPosition.tsx` ("State Job: Hours managed via ODHH" and
  "Remove booking"), the same component as the earlier "Locked · Appointment passed" finding.
