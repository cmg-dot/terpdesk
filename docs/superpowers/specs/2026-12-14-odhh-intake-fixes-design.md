# State form intake fixes: link in Location, passcode in Comment, Comment for interpreters, do-not-book (2026-12-14)

## Why
Josie's two WA ODHH requests:
- **#202788452:** the Zoom link was on the `Location:` line, and a city-only `Address:` was given. It showed as Hybrid, and the edit form hid the link.
- **#202788554:** the Comment's passcode wasn't read, and the Comment stayed staff-only. "Specific Interpreter Requested: Please do not book Michelle Fuller." read as a request.

Josie: "Anything that is on this form can be shared with terps as they normally receive all this information anyways."

## Causes found
- The parser misses a link that sits on the line below `Location:`, or inside `<…>`. `normalizeEmailText` takes `<https…>` for an HTML tag and strips it. The job then saves as "In person" with no link.
- The shared format rule counts any address as a physical place. So "In person" + link + "Lacey Lacey, Washington 98503" reads Hybrid.
- The edit form shows the meeting fields only for a Virtual format. "Hybrid" and a saved "In person" job with a link hide them.
- The passcode reader runs only when the form has no link. Its pattern takes "for" from "passcode for the Zoom link is 538628".
- Section 5, Comment included, is agency-private by design.
- "Please do not book …" is stored as the requested interpreter. The matcher never ticks it, but Staffing shows "Requested: Please do not book …".

## Decisions (owner, 2026-12-14)
- **1(a) Comment only.** Only section 5's Comment is copied into the interpreter-visible Appointment notes, as "Comment (state form): …":
  - links, meeting IDs and passcodes are taken out first, because an open offer must not reveal the meeting;
  - a sentence asking not to book someone is never copied;
  - a Comment that repeats the Appointment Note is not added twice.
  - All of section 5 stays in the agency-private notes.
- **2(a) Do-not-book is warn-only.** Negative phrasing ("do not book", "don't book", "no", "not", "avoid", "anyone but", "except", "never") is split from the request:
  - Staffing shows an amber "Do not book: <name>";
  - picking that person in the offer composer (which also holds Auto-book) or in Directly assign shows a warning, and the action still works;
  - it never ticks "Client requested".
- **Parser:**
  - read a link on the line below `Location:` and inside `<…>`;
  - a Comment's meeting link fills the meeting link only when the form gave none;
  - a phrase-aware passcode and meeting ID reader (the value must contain a digit) fills empty fields from the Comment or the Appointment Note.
- **Format rule:** an address with no street number (city, state, ZIP only) is not a physical place, so it never makes a job Hybrid.
- **Edit form:** the meeting section shows for Virtual or Hybrid, or when the job had a saved link, meeting ID or passcode when the form loaded.

## Review fix pass (fresh Opus review)
- **Ruling:** the "Comment (state form)" paragraph shows to BOOKED interpreters only, and open offers leave it out.
  - Why: the Comment is about the client, and ODHH forms have no client-name field to scrub against. Meeting details come in endless wordings ("Zoom ID ... PIN", a letters-only passcode, "meet.google.com/..."), so pattern-stripping alone can't keep an open offer free of the meeting.
  - Cost if wrong: an interpreter deciding on an offer doesn't see the Comment until they accept.
- Do-not-book wordings now recognized: "Do not book: X", "X - do not book", "X (do not book)", "X should not be booked", "DNB X", and lower case after an explicit "do not book".
- A Comment sentence is dropped only when it is about booking someone. "Client does not use ASL" and "No Q&A." are kept.
- The Comment stops at a Provider One / WA # / date-of-birth line below it.
- Only the form's first `Location:` line counts, never one in a quoted older form.
- A sentence holding a passcode or meeting ID is dropped whole, so there's no stray "The".
- Passcodes:
  - letters are allowed after a colon (restoring the parking-note lift);
  - never a door or gate code, a phone number, "2nd" or a placeholder.
- Deferred minors:
  - meeting details in an in-person job's Comment, or a second link in the Comment, are kept only in the private notes;
  - repeat emails fill a blank prepNotes on existing jobs with the Comment (fill-only, as designed), and the private-notes label reads "Appointment note (state form): Comment ...";
  - odd splits: "Kim or anyone except Michelle", "Prefer Kim, not Michelle", "Kim Page, Not Available Mondays" and "No CDI";
  - "Harborview Medical Center, Seattle, WA 98104" (no street number) with a link reads Virtual;
  - a ZIP+4 without the dash counts as a street;
  - the warning misses "M. Fuller", "Fuller" or a shared first name;
  - an all-capitals line below the Comment ends it early.

## Not changed
Emails: `prepNotes` is never emailed (requestChanges.ts marks it not email-safe), so security.md is unchanged. Jobs already saved keep their data. Josie fixes the two live jobs by hand.

## Tests (node:test, first)
- tests/intake/stateFormCasesAB.test.ts: both emails (made-up people) and their variants, the passcode reader, the Comment copy, the format rule.
- tests/requests/doNotBook.test.ts: the phrase splitter, requestedInterpreterOf, doNotBookOf, and the warning and badge markup.
