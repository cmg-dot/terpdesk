# ODHH in-person travel time: design

Date: 2026-12-03. Branch `feat/odhh-inperson-travel-time`. Requested by Josie, scope and answers confirmed by the owner the same day.

## Intent

Only ODHH state jobs allow travel time, and only when the interpreter travels (in person or hybrid). Interpreters were asking for travel time on jobs where it cannot be billed. So the app must stop *asking* for it, and must stop *accepting* it from interpreters, anywhere it does not apply. Staff keep their own ability to enter or approve travel.

## The rule (one pure function)

`isTravelTimeEligible({ data })` in `src/lib/travelEligibility.ts`. True only when both hold:

1. **Program is ODHH**: `data.intake.program` is `WA ODHH` or `wa_odhh` (`isOdhhProgram`). Apple Health and General never qualify; an SRN alone does not qualify.
2. **Modality is in person or hybrid.** Read `details.format` (else `data.format`) first, because staff can edit it; fall back to `details.formatCode` (set by the state-email parser). The words are checked in the order hybrid, virtual, in person. Pure virtual is out. An "In person" job that also has a meeting link is **out** (fail closed); a stated hybrid job is **in**, link or not. No format at all is **out**.

Not required: an SRN (staff-typed ODHH jobs often have none yet), so a blank or whitespace SRN changes nothing.

## Where it applies

| Place | Behaviour on an ineligible job |
|---|---|
| Accept dialog (app, mobile and desktop) | The "Do you need travel time?" question is not shown. |
| Email-link confirm page | Same. |
| `respondToOffer` and the email-link POST | The travel answer is optional and ignored; the offer is accepted and saves `travel_requested = NULL` ("not asked"). A forged or stale "yes" is dropped, never an error. |
| In-app hours form | Travel start/end not shown; the server drops any travel sent. |
| Cancellation form | Same gate, same server drop. |
| Billing | Staff may still approve travel. If an ineligible job carries travel minutes, the position gets a non-blocking warning. Nothing is zeroed. |

The server computes eligibility once (`travelEligible` on the offer/job view, `summarizeJob`, billing facts); the browser never works it out.

## Not changing

- Mileage legs (separate from travel time).
- Staff "Log State Job Hours" and the Hours review approved-travel field.
- Answers already saved on old offers. No migration (`offers.travel_requested` already allows `NULL`).

## Approaches considered

1. **Hide the question only.** Smallest, but a stale page or hand-built request can still save a "yes". Rejected.
2. **Hide the question and enforce on the server, with one shared rule** (chosen). Every prompt and every write reads the same function.
3. **Block at billing.** Would silently change what staff pay; Josie's problem is interpreters asking, not payroll. Kept as a warning only.

## Decisions on the owner's answers

Apple Health excluded; hybrid included; cancellation form included; staff override and billing warning kept.

## Test plan

Helper table (4 combinations plus hybrid, link, `wa_odhh`, Apple Health, blank SRN, stale `formatCode`); `parseAcceptAnswers`; `respondToOffer` and the link POST for each combination; confirm-page and form render tests; hours/cancellation server drop; billing warning; then a production build against `terpdesk_demo` with synthetic jobs, checked in a browser at 390 and 1280 wide.
