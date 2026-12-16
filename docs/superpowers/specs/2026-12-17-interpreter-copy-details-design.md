# Interpreter "Copy job details" upgrade (Paula's feedback)

**Status:** approved by the owner 2026-12-17 (Option A). Small change.

## Why

Paula pasted her Copy output: no SRN or organization, and `Address: Lacey, Lacey Lacey, Washington` on a virtual job. Cause: the state
form puts the host's city in Location (saved as the place name "Lacey") and in both Address boxes ("Lacey Lacey, Washington"); Copy joined
the place and the address with a comma and printed them on a virtual job without checking for a real street.

## Approaches

- **A (chosen):** upgrade Copy only, on both the app job page and the magic-link `/job-details`; the booking confirmation email is unchanged,
  so `security.md` holds (SRN, place and person names are never emailed).
- B: also add a clean Organization row and a name-free team count to the email (needs a `security.md` amendment). Not chosen.
- C: put the SRN in the email. Reverses a documented HIPAA rule. Not chosen.

## Copy text

Order: SRN, Organization, Date, Time, Format, Setting, Platform, Meeting link, Meeting ID, Place, Address, On-site contact, Team. A line
shows only when it has a value.

- **SRN:** the state's SRN as stored.
- **Organization:** a state job's billing organization through `billingOrganizationName` (the email's splitter, so
  "TAKEUCHI, RENEE - DVR" reads "DVR"); otherwise the requester's organization only when `sanitizeOrganization` passes it. Builder's call:
  `sanitizeOrganization` alone is not used on the billing field, because a known acronym lets a contact's name through.
- **Place / Address:** separate lines. A leading copy of the place's own name is dropped from the address ("Lacey Lacey, Washington" under
  "Lacey" reads "Lacey, Washington"); a place the address already names is not repeated. Only the place's name is collapsed, so a real
  doubled city ("Walla Walla") stays. A virtual job shows neither unless it has somewhere real to go (`hasStreetPlace`).
- **Team:** other booked interpreters' names; "N interpreters, teammate(s) to be confirmed" when none are booked; "Name, N more to be
  confirmed" when some are. No line on a solo job, or while the names are loading.
- **Never:** client name, DOB, MRN, notes, APT reference, title, passcode, teammates' emails.

## Builder's calls

- The magic link's Setting is the generic category that page already shows; the app shows its own setting label, as before.
- The app page loads team names through the existing session action (`getMyTeamContacts`); the magic link reads them server side with
  `copyTeamFor` after the link's own booked check. Both share `teammatesOn` (`src/lib/teamContacts.ts`).
