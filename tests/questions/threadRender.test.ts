import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QuestionThreadCard } from "@/components/requests/QuestionThreadCard";
import { QuestionConversation } from "@/components/jobDetails/QuestionConversation";
import { ANSWER_PREFIX } from "@/lib/clarificationThread";
import { buildThreads } from "@/lib/questionThread";

(globalThis as { React?: typeof React }).React = React;

/** What each side of a question conversation renders. */

const A = "11111111-1111-4111-8111-111111111111";
const Q1 = "aaaaaaaa-0000-4000-8000-000000000001";
const Q2 = "aaaaaaaa-0000-4000-8000-000000000002";
const Q3 = "aaaaaaaa-0000-4000-8000-000000000003";
const ask = (id: string, at: string, over: Record<string, unknown> = {}) => ({ id, interpreterId: A, interpreterName: "Avery Brooks", question: `Question ${id.slice(-1)}`, askedAt: at, ...over });
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
const noop = async () => null;

const card = (thread: ReturnType<typeof buildThreads>[number], over: Partial<React.ComponentProps<typeof QuestionThreadCard>> = {}) =>
  renderToStaticMarkup(React.createElement(QuestionThreadCard, { thread, expanded: true, onToggle: () => undefined, flashId: null, onAnswer: noop, ...over }));

describe("QuestionThreadCard (agency)", () => {
  const [many] = buildThreads([
    ask(Q1, "2026-12-15T09:00:00Z", { beforeAccepting: true }),
    ask(Q2, "2026-12-15T10:00:00Z"),
    ask(Q3, "2026-12-15T08:00:00Z", { answer: "Lot B.", answeredAt: "2026-12-15T08:30:00Z", answeredBy: "Dana O." }),
  ]);

  it("interpreter questions on the left, staff answers on the right, with the header, pills and the composer", () => {
    const h = card(many);
    const t = text(h);
    for (const s of ["AB", "Avery Brooks", "2 open", "3 questions", "Asked before accepting", "Lot B.", "Dana O.", "Reply to Avery", "Send answer", "Only Avery sees your answer"]) assert.ok(t.includes(s), s);
    assert.match(h, new RegExp(`data-question="${Q1}" data-side="theirs"`));
    assert.match(h, /data-side="mine"/);
    assert.match(h, /aria-expanded="true"/);
    assert.match(h, /aria-keyshortcuts="Meta\+Enter Control\+Enter"/);
  });

  it("with two open questions the composer answers the newest; the earlier one has Reply", () => {
    const h = card(many);
    assert.match(h, new RegExp(`data-answering="${Q2}"`));
    assert.equal((h.match(/>Reply<\/button>|Reply\s*<\/button>/g) ?? []).length, 1);
    assert.match(text(h), /Answering: Question 2/);
  });

  it("when the open question is not the last one asked, the composer says which question it answers", () => {
    const [t] = buildThreads([ask(Q1, "2026-12-15T09:00:00Z"), ask(Q2, "2026-12-15T10:00:00Z", { answer: "Yes.", answeredAt: "2026-12-15T10:05:00Z" })]);
    assert.match(text(card(t)), /Answering: Question 1/);
    const [last] = buildThreads([ask(Q1, "2026-12-15T09:00:00Z", { answer: "Yes.", answeredAt: "2026-12-15T09:05:00Z" }), ask(Q2, "2026-12-15T10:00:00Z")]);
    assert.ok(!text(card(last)).includes("Answering:"), "the question right above the box needs no label");
  });

  it("collapsed: the summary line only", () => {
    const [answered] = buildThreads([ask(Q3, "2026-12-15T08:00:00Z", { answer: "Lot B.", answeredAt: "2026-12-15T08:30:00Z" })]);
    const h = card(answered, { expanded: false });
    assert.match(h, /aria-expanded="false"/);
    assert.ok(text(h).includes("Answered") && text(h).includes("1 question"));
    assert.ok(!h.includes("data-question=") && !h.includes("data-composer"));
  });

  it("a deep-linked bubble shows the ring; without a request id there is no composer", () => {
    assert.match(card(many, { flashId: Q2 }), new RegExp(`data-question="${Q2}"[^>]*>\\s*<div class="[^"]*ring-2`));
    assert.ok(!card(many, { onAnswer: null }).includes("data-composer"));
  });
});

describe("QuestionConversation (interpreter)", () => {
  const view = (over: Partial<React.ComponentProps<typeof QuestionConversation>> = {}) =>
    renderToStaticMarkup(
      React.createElement(QuestionConversation, {
        questions: [{ id: Q1, question: "Parking?", askedAt: "2026-12-15T09:00:00Z" }],
        messages: [{ id: "m1", text: `${ANSWER_PREFIX}Lot B.`, from: "Dana O.", sentAt: "2026-12-15T09:30:00Z" }],
        target: { kind: "link", token: "t" },
        timeZone: "America/New_York",
        ...over,
      }),
    );

  it("my question on the right, the agency's answer on the left with an Answer badge and no raw prefix", () => {
    const h = view();
    const t = text(h);
    assert.ok(t.includes("Questions and messages") && t.includes("Parking?") && t.includes("You ·") && t.includes("Lot B.") && t.includes("Dana O."));
    assert.match(h, />Answer</);
    assert.ok(!t.includes("Answer to your question"));
    assert.ok(h.indexOf('data-side="mine"') < h.indexOf('data-side="theirs"'), "oldest first");
    assert.ok(t.includes("Ask the agency") && t.includes("Only agency staff see your question"));
  });

  it("a pending offer says it stays open; loading and errors show in place", () => {
    assert.ok(text(view({ pending: true })).includes("The offer stays open."));
    assert.ok(text(view({ questions: null, messages: null })).includes("Loading messages"));
    assert.match(view({ error: "We could not load messages for this job." }), /role="alert"/);
    assert.ok(text(view({ questions: [], messages: [] })).includes("No messages about this job yet."));
  });
});

describe("copy", () => {
  it("no em dashes in the conversation UI", () => {
    const files = ["src/components/questions/Bubble.tsx", "src/components/questions/Composer.tsx", "src/components/requests/QuestionThreadCard.tsx", "src/components/requests/ClarificationsCard.tsx", "src/components/jobDetails/QuestionConversation.tsx", "src/components/jobDetails/ClarificationButton.tsx", "src/lib/questionThread.ts"];
    for (const f of files) assert.ok(!readFileSync(join(process.cwd(), f), "utf8").includes("—"), f);
  });
});
