import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ClientRequestedCheckbox } from "@/components/requests/staffing/ClientRequestedCheckbox";
import { RequestedInterpreterBadge } from "@/components/requests/staffing/RequestedInterpreterBadge";

(globalThis as { React?: typeof React }).React = React;

/** Staff side of "Client requested": the checkbox on an offer or a direct assignment, and the possible-match hint. */

const badge = (match: { kind: "exact" | "possible"; id: string; name: string } | null) =>
  renderToStaticMarkup(
    React.createElement(RequestedInterpreterBadge, { requestedName: "Kimberly", match, alreadyBooked: false, openPosition: 1, showPosition: false, onSelect: () => undefined }),
  );

describe("ClientRequestedCheckbox", () => {
  it("a labelled checkbox, ticked or not", () => {
    const on = renderToStaticMarkup(React.createElement(ClientRequestedCheckbox, { checked: true, onChange: () => undefined }));
    assert.match(on, /<label[^>]*>[\s\S]*<input[^>]*type="checkbox"[^>]*checked=""[\s\S]*Client requested[\s\S]*<\/label>/);
    const off = renderToStaticMarkup(React.createElement(ClientRequestedCheckbox, { checked: false, onChange: () => undefined }));
    assert.ok(!/checked=""/.test(off));
  });
});

describe("RequestedInterpreterBadge", () => {
  it("a first name that fits one person: the possible match, and Select", () => {
    const html = badge({ kind: "possible", id: "i-kim", name: "Kimberly Page" });
    assert.ok(html.includes("Possible match: Kimberly Page"));
    assert.match(html, /<button[^>]*>Select Kimberly Page<\/button>/);
  });
  it("an exact match: Select, without the possible-match words", () => {
    const html = badge({ kind: "exact", id: "i-kim", name: "Kimberly Page" });
    assert.ok(!html.includes("Possible match"));
    assert.match(html, /Select Kimberly Page/);
  });
  it("no match: not found", () => {
    assert.ok(badge(null).includes("Not found on your roster by that name"));
  });
});
