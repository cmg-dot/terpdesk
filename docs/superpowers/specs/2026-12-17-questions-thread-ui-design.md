# Questions thread UI (agency and interpreter)

**Status:** approved by the owner 2026-12-17 (Option B). Branch `feat/questions-thread-ui`.

## Why

"Questions from interpreters" was a heavy amber box with a flat list, a pop-up to answer, no collapse, and a `?question=` link the
request page never read. Interpreters never saw their own question: only the answer, as "Answer to your question: ...". Both sides
should read as one symmetrical conversation.

## Constraints

- No change to tables, write actions, the answer/ask server actions' contracts, notifications or emails.
- One addition: a READ-ONLY query that returns an interpreter's own questions on one job (id, text, time only), scoped to the
  signed-in interpreter's own offer (app) or the magic link's interpreter and job (`/job-details`).
- The data allows one answer per question. A follow-up is a new question, so a "thread" is one interpreter's questions on the job,
  in time order, with the answers between them. "Resolved" means "answered".
- No em dashes in UI copy. Light and Dark, every accent (ASL Professionals included). Reduced motion respected.

## Approaches

1. **Group per interpreter, client-side (chosen).** Pure grouping over `requests.data.clarifications`, which the page already has.
2. A real thread table with replies: needs a migration and new write paths. Out of scope.
3. Restyle the flat list only: cheap, but no conversation and no collapse.

## Design

**Agency (`ClarificationsCard`)**: surface card, heading "Questions from interpreters" with an "N open · M total" pill ("All
answered · M total" when none is open). One collapsible conversation per interpreter: avatar initials, name, Open/Answered pill,
summary line. Interpreter bubbles left (neutral, "Asked before accepting" pill), staff answers right (`--tint`/`--tint-ink`). An answer
that does not directly follow its question carries a one-line quote of it. Conversations with an open question, or the one named by
`?question=`, start expanded; answered ones start collapsed. A deep link scrolls to its bubble and flashes a fading accent ring. The
inline composer (Cmd/Ctrl+Enter sends, Enter is a newline, draft kept on error) answers the newest open question; an earlier open
question has a "Reply" trigger that points the composer at it. Calls the existing `answerQuestion` action. The dashboard banner keeps
`AnswerQuestionDialog`.

**Interpreter (app job page and `/job-details`)**: one `QuestionConversation`: own questions right (accent), agency messages left,
answers with an "Answer" badge (prefix stripped), inline "Ask the agency" composer calling the existing ask actions. Home's offer card
keeps the modal, restyled.

**Motion**: ~200ms height on expand/collapse, new bubbles fade up 6px, `MotionConfig reducedMotion="user"`.

## Left to the builder

Exact spacing, the summary wording, the quote length (one line, truncated).
