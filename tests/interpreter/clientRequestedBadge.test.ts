import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ClientRequestedBadge } from "@/components/interpreter/ClientRequestedBadge";
import { OfferTags } from "@/components/interpreter/OfferTags";
import { UpcomingJobCard } from "@/components/interpreter/jobs/UpcomingJobCard";
import type { Job } from "@/context/InterpreterJobsContext";

(globalThis as { React?: typeof React }).React = React;

/** "Client requested" in the interpreter app (owner, Batch 2): a text pill on the offer cards, the job page and the Jobs list card. */

const job = (over: Partial<Job> = {}): Job => ({
  id: "o-1", requestId: "r-1", title: "Lakeshore Family Clinic", dateString: "", status: "booked", location: "310 Lakeshore Dr", isVirtual: false,
  startsAt: "2027-01-15T17:00:00.000Z", endsAt: "2027-01-15T18:30:00.000Z", timeZone: "America/Los_Angeles", setting: "Medical", ...over,
});
const card = (j: Job) => renderToStaticMarkup(React.createElement(UpcomingJobCard, { job: j, now: Date.parse("2026-12-13T00:00:00Z"), serviceRecords: [] }));

describe("ClientRequestedBadge", () => {
  it("says it in words, keeps to one line and hides the icon from screen readers", () => {
    const html = renderToStaticMarkup(React.createElement(ClientRequestedBadge));
    assert.match(html, /data-client-requested=""/);
    assert.match(html, /whitespace-nowrap/);
    assert.match(html, /<svg[^>]*aria-hidden="true"/);
    assert.ok(html.includes("Client requested"));
  });
});

describe("OfferTags", () => {
  it("shows it on an offer the client asked for, and not otherwise", () => {
    assert.ok(renderToStaticMarkup(React.createElement(OfferTags, { clientRequested: true, positionCount: 1 })).includes("Client requested"));
    assert.ok(!renderToStaticMarkup(React.createElement(OfferTags, { positionCount: 1 })).includes("Client requested"));
  });
});

describe("UpcomingJobCard", () => {
  it("a booking or an offer the client asked for shows it", () => {
    assert.ok(card(job({ clientRequested: true })).includes("Client requested"));
    assert.ok(card(job({ status: "pending", clientRequested: true })).includes("Client requested"));
  });
  it("one they didn't, doesn't", () => {
    assert.ok(!card(job()).includes("Client requested"));
  });
});
