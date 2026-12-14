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

## Known limits (my calls)

- A single upper-case word reads as a code ("RENEE" alone would show). A first name alone in the billing field is unlikely.
- A clinic named after a person ("Renee Takeuchi Health") shows. That is the organization's own name.
- No stored data changes. The rule reads `requester.billOrg` when the email is built, so existing jobs pick it up in their next offer or confirmation email.
