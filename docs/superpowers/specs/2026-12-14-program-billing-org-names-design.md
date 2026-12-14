# Program shows the Billing Organization Name (Josie, 2026-12-14): design

**Size:** small. No migration. This replaces the allowlist set out in `2026-12-14-email-format-billing-org-design.md`, which allowed only an exact code.

## Why

State requests come from many organizations and regional branches, for example Seattle Children's, Sound Mental Health, DSB, DOL, DOL-Lakewood, DOL-Vancouver, DOL-Tacoma and Olympic College. Josie wants Program in the offer and booking confirmation emails to show the form's Billing Organization Name as written. Today a short allowlist of codes reduces everything else to "WA ODHH".

## Rule: `billingOrganizationName` in `lib/emailOrganization.ts`

1. Tidy the value: control characters, extra spacing, outer quotes, curly apostrophes become `'`, and en or em dashes become `-`.
2. Drop the state's leading dash, then split the value at spaced dashes (" - "), commas and brackets.
3. Keep only the pieces that name an organization. A piece is kept when it:
   - is not a placeholder;
   - holds no email address, link or domain, and fewer than 4 digits;
   - and is one of the following:
     - a short code (`DVR`, `L&I`, `DOL-Lakewood`, `DOL-Port Angeles`);
     - a piece starting with a known agency (`DVR Access for Employees`, `DSHS Region 3`);
     - a piece holding an organization word (hospital, clinic, health, college, children's, department, services and others);
     - a known health system (Kaiser Permanente and others).
4. If the first kept piece is a code, use the code: "- DVR - DVR Access for Employees" reads "DVR", as before. Otherwise join the kept pieces with " - ".
5. Return null when nothing is left or the result is over 100 characters. Program then keeps "WA ODHH".

Because the field is filtered piece by piece, a contact's name is dropped wherever it sits:
- "Renee Takeuchi - DVR", "DVR - Renee Takeuchi", "Renee Takeuchi (DVR)" and "RENEE TAKEUCHI - DVR" all read "DVR";
- "Renee Takeuchi, WSH" reads "WSH";
- "Seattle Children's - Jane Doe" reads "Seattle Children's".

An agency only counts as the first word of a piece, so "Renee Takeuchi DVR" and "Pat Lee SCC" give nothing.

## Unchanged

- **Which emails show it:** only the offer and booking confirmation, on state jobs (Option A).
- **Every other email:** the 24-hour reminder, updates, cancellations and removals keep "WA ODHH".
- **`JobSummary.program`:** the funding label that billing reads, unchanged.
- **The offer's Organization row:** it still hides itself when it names the same organization as Program, now compared case-insensitively through the same rule.
- **Escaping:** HTML escaping is unchanged.

## Privacy

- A name like "Sound Mental Health" or "Seattle Children's" says what kind of care it is. The email's Setting row already does that ("Mental Health", "Medical"), and the offer's Organization row has allowed names like "Seattle Children's Hospital" since Phase 41.
- The client, address, SRN and notes are still never emailed.
- `security.md` section 4 is updated to say exactly this.

## Approaches considered

- **Filter piece by piece (chosen):** shows names as written, and drops contact details wherever they sit.
- **Pass the value through, with a person-name detector:** a name is indistinguishable from "Olympic College" or "Sound Mental" without org words, so contacts would leak or real names would be lost.
- **A longer allowlist:** misses every new branch Josie meets and needs a code change each time.

## Review (fresh Opus review, 2026-12-14): the rule was tightened

The first rule above let a person's name through several other shapes. The rule that shipped is `billingOrganizationName` as it now reads, and `security.md` section 4 describes it. Steps 2 to 4 of the first rule are superseded.

The leaks the review found:
- **A known code at the start of a piece let anything after it through:** "DVR/Renee Takeuchi", "DVR: …", "DVR John Smith", "DVR attn …", and a newline or a Unicode dash.
- **Any upper-case word counted as a code:** "NGUYEN", and "SMITH, JOHN" read "SMITH". When a client has no billing organization, the request form copies the client's own name into the billing field, and an Apple Health client can be an individual, so a client's surname could reach the email.
- **An organization word let a name in the same piece through:** "Seattle Children's Jane Doe", "Jane Doe at Sound Mental Health", "Medical appt for John Smith".
- **Fewer than 4 digits let addresses and ID fragments through:** "Office at 12 Main St", "DVR SRN 202".

The fixes, each covered by a failing test first (`tests/jobs/programBillingOrg.test.ts`, "review fixes"):
- **Splitting:** the field is split at line breaks, any Unicode dash with spaces around it, and `, ; : | / ( ) [ ]`. "c/o" reads as "attn". Each piece is trimmed of stray dashes.
- **Codes:** only KNOWN agency codes count as codes (the acronym list plus SCC, WSH and DOL), with at most a one-word branch. A known code that opens a longer piece shows the code alone.
- **Names:** a name must END with an organization word or a health system, or read "<organization word> of ...". It may have no digit, and no title, credential or person word (Dr., MD, attn, at, patient, client, appt, visit, counselor).
- **Apostrophe:** "Childrens" without an apostrophe counts as an organization word.

## Known limits

- **A name directly before the organization's name** in the same piece shows as written: "Jane Doe Seattle Children's".
- **A practice named after a person** shows: "Renee Takeuchi Health".
- **A one-word branch after a known code** shows, so "DOL-Renee" would. A two-word branch reads as the code alone: "DOL-Port Angeles" reads "DOL".
- **Unknown codes are left out:** "University of Washington - DECOD" reads "University of Washington".
- **Names that don't end with an organization word** give "WA ODHH": Providence, Swedish, WorkSource, City of Seattle and similar. None of these showed before either, and Josie can tell us which ones she meets.

## Deferred minors

- "- ODHH - Office of the Deaf and Hard of Hearing" shows the description, not "WA ODHH".
- The offer shows both "Seattle Children's" (Program) and "Seattle Children's Hospital" (Organization). This is cosmetic.
- **Pre-existing, not in this change:** the offer email's own Organization row (`sanitizeOrganization`) still accepts shapes like "DVR Renee Takeuchi". The same piece filter would fix it, as a separate follow-up.
- No stored data changes. The rule reads `requester.billOrg` when the email is built, so existing jobs pick it up in their next offer or confirmation email.
