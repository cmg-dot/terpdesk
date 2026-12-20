# Previously booked on cancelled jobs (staff)

**Why:** when Josie reviews cancelled jobs, she can't tell who had been booked (e.g. William Ross) without looking elsewhere.

**Goal:** staff see "Previously booked: <name>" on a cancelled job's page and on its Requests list card.

**Non-goals:** interpreter screens, the billable-cancellation work (Item 1, Option B, waiting on Josie), and search by previous interpreter.

**Anti-goal:** any change to a job's status, staffing count or pending-offer flag.

## Decided (owner, 2026-12-20)
- **Job page:** one line inside the red "This appointment was cancelled" box on `/requests/[id]`.
- **List card:** the same line on cancelled cards in the Requests list.
- **Who counts as previously booked:** offers with status `cancelled`, which only cancelling or voiding a job sets, plus older `accepted` offers still on a cancelled job. "Remove booking" sets `withdrawn`, so those removed earlier are not counted.
- **Positions:** shown as "(Position N)" only when the job has more than one position, such as ASL + CDI.
- No database migration.

## Approaches
- **Chosen:** work the list out once in `mapRequestRow`, the one place job state is worked out today. The job page and the list row both read it there. The list loader also reads `cancelled` offers, through a new `"list"` scope used only by the Requests list. The status logic ignores those offers, and the list row's `offers` still carries only pending and accepted ones.
- **Rejected:** a separate query per card (an extra round trip for every list load), and widening the existing `"open"` scope (the dashboard summary and the hours review use it and don't need the extra rows).

## Left to the builder (my calls)
- **Position number:** the job's own numbering (`positionOrdinal`), as Staffing shows it.
- **Duplicates:** the same name on the same position is listed once.
- **Sort order:** by position, then name.
- **Missing name:** a booking with no name shows "Unknown interpreter".
- **Voided and returned jobs:** the list card shows the line for any cancelled card, voided or returned ones included (their bookings were closed the same way). The job page shows it only in the plain cancelled box, as asked.
