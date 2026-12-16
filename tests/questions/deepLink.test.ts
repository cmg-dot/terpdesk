import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/** The request page's questions card: grouping, the count, and which conversations start open (including a `?question=` link). */

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const Q1 = "aaaaaaaa-0000-4000-8000-000000000001";
const Q2 = "aaaaaaaa-0000-4000-8000-000000000002";
const Q3 = "aaaaaaaa-0000-4000-8000-000000000003";
let query = "";
let ClarificationsCard: (props: { clarifications: unknown }) => React.ReactElement | null;

before(async () => {
  mock.module("next/navigation", {
    namedExports: { useParams: () => ({ id: "44444444-4444-4444-8444-444444444444" }), useSearchParams: () => new URLSearchParams(query) },
  });
  ({ ClarificationsCard } = await import("@/components/requests/ClarificationsCard"));
});

const stored = [
  { id: Q1, interpreterId: A, interpreterName: "Avery Brooks", question: "Open one", askedAt: "2026-12-15T09:00:00Z" },
  { id: Q2, interpreterId: B, interpreterName: "Jordan Lee", question: "Answered one", askedAt: "2026-12-14T09:00:00Z", answer: "Yes.", answeredAt: "2026-12-14T09:10:00Z" },
  { id: Q3, interpreterId: B, interpreterName: "Jordan Lee", question: "Answered two", askedAt: "2026-12-14T10:00:00Z", answer: "No.", answeredAt: "2026-12-14T10:10:00Z" },
];
const render = (q: string) => {
  query = q;
  return renderToStaticMarkup(React.createElement(ClarificationsCard, { clarifications: stored }));
};

describe("ClarificationsCard", () => {
  it("one conversation per interpreter; the open one starts expanded, the answered one collapsed", () => {
    const h = render("");
    assert.match(h, /1 open · 3 total/);
    assert.equal((h.match(/data-thread=/g) ?? []).length, 2);
    assert.ok(h.includes(`data-question="${Q1}"`));
    assert.ok(!h.includes(`data-question="${Q2}"`), "Jordan's answered conversation is collapsed");
    assert.match(h, /id="questions"/);
  });

  it("?question= opens the conversation it names, even when answered", () => {
    assert.ok(render(`question=${Q3}`).includes(`data-question="${Q3}"`));
  });

  it("a ?question= that is not on this request opens nothing extra", () => {
    assert.ok(!render("question=aaaaaaaa-0000-4000-8000-000000000009").includes(`data-question="${Q2}"`));
    assert.ok(!render("question=<script>").includes(`data-question="${Q2}"`));
  });

  it("nothing at all when there are no questions", () => {
    query = "";
    assert.equal(renderToStaticMarkup(React.createElement(ClarificationsCard, { clarifications: [] })), "");
  });
});
