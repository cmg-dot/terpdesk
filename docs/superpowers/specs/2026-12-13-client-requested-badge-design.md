# "Client requested" on offers and bookings (Phase 41, Batch 2): design

**Date:** 2026-12-13. **Size:** small (no migration). Owner decisions are marked; the rest is my call.

## Why

Josie (job 202788553) wants interpreters to know when the client asked for them by name. Today the requested name only sits on the request (`requests.data.intake.requestedInterpreter`, from the state form or the request form). It shows staff a "Requested: …" badge with a one-click "Select". That shortcut never fires for a first name alone ("Kimberly"), because the name matcher deliberately refuses first names (`odhhVerificationParser.ts` `sameInterpreterName`). The interpreter is never told.

## What it does

### Storage (owner)

- **Where:** `requests.data.clientRequested = { "<interpreterId>": true }`, one entry per interpreter. An absent key means not requested.
- **Offers:** written by `createOffer` in the same write that records the offer's position.
- **Direct assignments:** written by `bookInterpreterDirectly` in the same write.
- **Values:** `clientRequested: true` adds the key, `false` removes it, and omitted (auto-book, older callers) leaves it alone.
- **No migration.**

### Matching and the staff controls (owner)

- **Two kinds of match.** `matchRequestedInterpreter(roster, requestedName)` returns one of:
  - `exact`: the existing unique full-name match (`pickByReportName`: same first and last name, ignoring capitals, punctuation and suffixes);
  - `possible`: the requested name is a single word, and exactly one roster person has that first name ("Kimberly" → "Kimberly Page");
  - nothing.
- **The badge** above Staffing keeps "Requested: …" and adds the possible match:
  - **Exact match:** as today, "Select Kimberly Page".
  - **Possible match:** "Possible match: Kimberly Page" with the same "Select" button. My call: selecting only fills the picker, as it does today.
  - **Two Kimberlys, or nobody:** "Not found on your roster by that name. Search for them below." (unchanged).
- **A "Client requested" checkbox** sits in the offer form and in "Directly assign", shown once someone is picked.
- **The default tick is on only when the picked person's name is an exact full-name match** for the requested name (`sameInterpreterName`). A possible match is never auto-ticked.
- **Choosing a different person resets it to that person's default.** Staff can tick or untick freely.
- **The starting tick** follows a person already marked for this job, so re-offering or assigning them never silently clears it (review fix). Otherwise it follows the exact-match rule.
- **Auto-book** sits under the same checkbox in the offer form, so it carries the tick too (review fix). A caller that sends nothing leaves the stored flag alone.

### Offer email (owner)

- **When `clientRequested` is set** for that interpreter, the offer email carries one line above the details: "The client asked for you by name." It appears in both the HTML and the text.
- **No client name, address or reference.** No em dashes.
- **Other emails:** the booking confirmation and other emails are unchanged (not asked).

### Interpreter app (owner)

- **The badge:** a "Client requested" text pill with a star icon (the icon is hidden from screen readers; the words carry the meaning).
- **Where it shows:**
  - Home's offer cards and the job page while an offer is pending, through `OfferTags`;
  - the Jobs list card (`UpcomingJobCard`), on an offer or a booking;
  - the job page header once booked.
- **Data:** `getInterpreterOffers` sends one boolean per offer, `clientRequested`, read for that offer's own interpreter. Nothing else about the request is added.
- **At 390px:** the pill doesn't wrap mid-word (`whitespace-nowrap`), and the pill rows already wrap as a whole.

## Non-goals

- No change to how the requested name is captured, and no auto-sending.
- No flag in the booking confirmation, the reminder or staff emails.
- No staff list column.

## Approaches considered

- **Per interpreter in `requests.data` (picked, owner):** no migration. Every interpreter surface already reads the request's data, and a re-offer to the same person keeps it.
- **A column on `offers`:** typed and reportable, but it needs a production migration, and it is lost when an offer is replaced.
