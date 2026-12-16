import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ANSWER_PREFIX, ownQuestions } from "@/lib/clarificationThread";
import { buildThreads, countLabel, deepLinkTarget, initialsOf, interpreterConversation, replyTarget, startsExpanded } from "@/lib/questionThread";

/** The questions card and the interpreter's conversation, from the stored questions: grouping, order, open vs collapsed, deep links. */

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const q = (id: string, interpreterId: string, name: string, askedAt: string, over: Record<string, unknown> = {}) => ({ id, interpreterId, interpreterName: name, question: `Question ${id.slice(0, 2)}`, askedAt, ...over });
const Q1 = "aaaaaaaa-0000-4000-8000-000000000001";
const Q2 = "aaaaaaaa-0000-4000-8000-000000000002";
const Q3 = "aaaaaaaa-0000-4000-8000-000000000003";
const Q4 = "aaaaaaaa-0000-4000-8000-000000000004";

const stored = [
  q(Q1, A, "Avery Brooks", "2026-12-15T09:00:00Z", { beforeAccepting: true, answer: "Lot B.", answeredAt: "2026-12-15T09:30:00Z", answeredBy: "Dana O." }),
  q(Q2, A, "Avery Brooks", "2026-12-15T10:00:00Z"),
  q(Q3, B, "Jordan Lee", "2026-12-14T08:00:00Z", { answer: "Yes.", answeredAt: "2026-12-14T08:10:00Z", answeredBy: "Sam" }),
  { id: "bad" },
];

describe("buildThreads", () => {
  it("one conversation per interpreter, questions and answers in time order, open ones first", () => {
    const threads = buildThreads(stored);
    assert.deepEqual(threads.map((t) => t.name), ["Avery Brooks", "Jordan Lee"]);
    const avery = threads[0];
    assert.deepEqual(avery.bubbles.map((b) => `${b.kind}:${b.kind === "question" ? b.id : b.questionId}`), [`question:${Q1}`, `answer:${Q1}`, `question:${Q2}`]);
    assert.deepEqual(avery.openIds, [Q2]);
    assert.equal(avery.total, 2);
    assert.equal(avery.initials, "AB");
    const first = avery.bubbles[0];
    assert.ok(first.kind === "question" && first.beforeAccepting && !first.open);
    const answer = avery.bubbles[1];
    assert.ok(answer.kind === "answer" && answer.by === "Dana O." && answer.quote === null, "an answer right after its question needs no quote");
    assert.deepEqual(threads[1].openIds, []);
  });

  it("an answer that arrives after a later question quotes the question it answers", () => {
    const late = [q(Q1, A, "Avery Brooks", "2026-12-15T09:00:00Z", { question: "Is there parking at the clinic on Main Street near the north entrance, please?", answer: "Lot B.", answeredAt: "2026-12-15T11:00:00Z" }), q(Q2, A, "Avery Brooks", "2026-12-15T10:00:00Z")];
    const [t] = buildThreads(late);
    const answer = t.bubbles[2];
    assert.ok(answer.kind === "answer");
    assert.equal(answer.quote, "Is there parking at the clinic on Main Street near the north entrance, p…");
  });

  it("an answer sent from the card shows at once, by You", () => {
    const [t] = buildThreads(stored, { [Q2]: { answer: "Use the side door.", at: "2026-12-15T10:05:00Z" } });
    assert.deepEqual(t.openIds, []);
    const last = t.bubbles[t.bubbles.length - 1];
    assert.ok(last.kind === "answer" && last.text === "Use the side door." && last.by === "You");
  });

  it("questions without an interpreter id group by name, and nothing malformed gets in", () => {
    const threads = buildThreads([{ id: Q1, question: "x", askedAt: "2026-12-15T09:00:00Z", interpreterName: "Casey" }, { id: Q2, question: "y", askedAt: "2026-12-15T09:05:00Z", interpreterName: "Casey" }, null, "x"]);
    assert.equal(threads.length, 1);
    assert.equal(threads[0].total, 2);
    assert.deepEqual(buildThreads(undefined), []);
  });
});

describe("open, collapsed and deep-linked", () => {
  const threads = buildThreads(stored);
  it("a conversation with an open question starts expanded; an answered one starts collapsed unless the link names it", () => {
    assert.equal(startsExpanded(threads[0], null), true);
    assert.equal(startsExpanded(threads[1], null), false);
    assert.equal(startsExpanded(threads[1], Q3), true);
  });
  it("?question= matches only a question on this request", () => {
    assert.deepEqual(deepLinkTarget(Q3, threads), { threadKey: threads[1].key, questionId: Q3 });
    for (const bad of [null, "", Q4, "not-a-uuid", `${Q3}x`]) assert.equal(deepLinkTarget(bad, threads), null, String(bad));
  });
  it("the count pill", () => {
    assert.equal(countLabel(threads), "1 open · 3 total");
    assert.equal(countLabel(buildThreads([stored[0]])), "All answered · 1 total");
  });
});

describe("replyTarget", () => {
  const many = buildThreads([q(Q1, A, "Avery Brooks", "2026-12-15T09:00:00Z"), q(Q2, A, "Avery Brooks", "2026-12-15T10:00:00Z"), q(Q3, A, "Avery Brooks", "2026-12-15T11:00:00Z", { answer: "x", answeredAt: "2026-12-15T11:01:00Z" })])[0];
  it("the composer answers the newest open question, or the earlier one its Reply picked", () => {
    assert.deepEqual(many.openIds, [Q1, Q2]);
    assert.equal(replyTarget(many, null), Q2);
    assert.equal(replyTarget(many, Q1), Q1);
    assert.equal(replyTarget(many, Q3), Q2, "an answered question cannot be picked");
    assert.equal(replyTarget(buildThreads([stored[0]])[0], null), null);
  });
});

describe("initialsOf", () => {
  it("first and last initials", () => {
    assert.equal(initialsOf("Avery Brooks"), "AB");
    assert.equal(initialsOf("  mary ann  de la cruz "), "MC");
    assert.equal(initialsOf("Avery"), "A");
    assert.equal(initialsOf(""), "?");
  });
});

describe("ownQuestions", () => {
  it("only this interpreter's questions, and only the id, text and time (never the answer or anyone else's)", () => {
    assert.deepEqual(ownQuestions(stored, A), [
      { id: Q2, question: "Question aa", askedAt: "2026-12-15T10:00:00Z" },
      { id: Q1, question: "Question aa", askedAt: "2026-12-15T09:00:00Z" },
    ]);
    assert.deepEqual(ownQuestions(stored, "33333333-3333-4333-8333-333333333333"), []);
    assert.deepEqual(ownQuestions(stored, ""), []);
    assert.deepEqual(ownQuestions(null, A), []);
  });
});

describe("interpreterConversation", () => {
  it("my questions and the agency's messages in time order; an answer loses its prefix and is marked", () => {
    const bubbles = interpreterConversation(
      [{ id: Q1, question: "Parking?", askedAt: "2026-12-15T09:00:00Z" }],
      [
        { id: "m2", text: `${ANSWER_PREFIX}Lot B.`, from: "Dana O.", sentAt: "2026-12-15T09:30:00Z" },
        { id: "m1", text: "Please arrive early.", from: null, sentAt: "2026-12-14T09:00:00Z" },
      ],
    );
    assert.deepEqual(bubbles, [
      { side: "agency", kind: "message", id: "m1", text: "Please arrive early.", at: "2026-12-14T09:00:00Z", from: null },
      { side: "me", kind: "question", id: Q1, text: "Parking?", at: "2026-12-15T09:00:00Z" },
      { side: "agency", kind: "answer", id: "m2", text: "Lot B.", at: "2026-12-15T09:30:00Z", from: "Dana O." },
    ]);
  });
});
