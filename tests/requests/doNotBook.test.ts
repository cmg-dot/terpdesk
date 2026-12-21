import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DoNotBookBadge, DoNotBookWarning } from "@/components/requests/staffing/DoNotBookNotice";
import { clientRequestedStart, doNotBookNameFor, doNotBookOf, requestedInterpreterOf } from "@/lib/clientRequested";
import { splitInterpreterRequest } from "@/lib/interpreterRequestText";

(globalThis as { React?: typeof React }).React = React;

/**
 * "Specific Interpreter Requested: Please do not book Michelle Fuller." (#202788554, made-up people): a do-not-book, never a request.
 * Warn-only (owner, 2026-12-14): staff see it and are warned when they pick that person, and can still go ahead.
 */

const ROSTER = [
  { id: "i-mf", name: "Michelle Fuller" },
  { id: "i-kp", name: "Kimberly Page" },
  { id: "i-je", name: "Jordan Ellis" },
];

describe("splitInterpreterRequest", () => {
  it("negative phrasing names who not to book, and is not a request", () => {
    for (const text of [
      "Please do not book Michelle Fuller.",
      "Do not book Michelle Fuller",
      "Don't book Michelle Fuller",
      "Please don’t send Michelle Fuller",
      "No Michelle Fuller please",
      "Not Michelle Fuller",
      "Avoid Michelle Fuller",
      "Anyone but Michelle Fuller",
      "Anyone except Michelle Fuller",
      "Never Michelle Fuller",
    ]) assert.deepEqual(splitInterpreterRequest(text), { requested: null, doNotBook: ["Michelle Fuller"] }, text);
  });
  it("a request and a do-not-book in one line, and several names", () => {
    assert.deepEqual(splitInterpreterRequest("Kimberly Page, not Michelle Fuller"), { requested: "Kimberly Page", doNotBook: ["Michelle Fuller"] });
    assert.deepEqual(splitInterpreterRequest("Please do not book Michelle Fuller or Jordan Ellis."), { requested: null, doNotBook: ["Michelle Fuller", "Jordan Ellis"] });
  });
  it("everything else is the request as written", () => {
    assert.deepEqual(splitInterpreterRequest("Kimberly Page"), { requested: "Kimberly Page", doNotBook: [] });
    assert.deepEqual(splitInterpreterRequest("Nora Fisk"), { requested: "Nora Fisk", doNotBook: [] });
    // "No preference" asks for nobody (owner, 2026-12-22): see doNotBookAudit.test.ts.
    assert.deepEqual(splitInterpreterRequest("No preference"), { requested: null, doNotBook: [] });
    assert.deepEqual(splitInterpreterRequest("   "), { requested: null, doNotBook: [] });
  });
});

describe("the request's data", () => {
  const negative = { intake: { requestedInterpreter: "Please do not book Michelle Fuller." } };
  it("a do-not-book is never the requested interpreter, so Client requested never ticks", () => {
    assert.equal(requestedInterpreterOf(negative), null);
    assert.equal(clientRequestedStart(requestedInterpreterOf(negative), ROSTER[0], negative), false);
    assert.equal(requestedInterpreterOf({ requester: { reqInterpreter: "Kimberly Page" }, ...negative }), "Kimberly Page");
  });
  it("doNotBookOf reads both fields, once each name", () => {
    assert.deepEqual(doNotBookOf(negative), ["Michelle Fuller"]);
    assert.deepEqual(doNotBookOf({ requester: { reqInterpreter: "Not Michelle Fuller" }, ...negative }), ["Michelle Fuller"]);
    assert.deepEqual(doNotBookOf({ intake: { requestedInterpreter: "Kimberly Page" } }), []);
  });
  it("doNotBookNameFor: the name when the picked person is that interpreter", () => {
    assert.equal(doNotBookNameFor(ROSTER, ["Michelle Fuller"], "i-mf"), "Michelle Fuller");
    assert.equal(doNotBookNameFor(ROSTER, ["Michelle Fuller"], "i-kp"), null);
    assert.equal(doNotBookNameFor(ROSTER, [], "i-mf"), null);
  });
});

describe("the staff notices", () => {
  it("an amber Do not book badge on Staffing", () => {
    const html = renderToStaticMarkup(React.createElement(DoNotBookBadge, { names: ["Michelle Fuller", "Jordan Ellis"] }));
    assert.ok(html.includes("Do not book: Michelle Fuller, Jordan Ellis"), html);
    assert.match(html, /data-do-not-book=""/);
    assert.equal(renderToStaticMarkup(React.createElement(DoNotBookBadge, { names: [] })), "");
  });
  it("a warning that still lets staff go ahead", () => {
    const html = renderToStaticMarkup(React.createElement(DoNotBookWarning, { name: "Michelle Fuller" }));
    assert.match(html, /role="alert"/);
    assert.ok(html.includes("The request asks not to book Michelle Fuller."));
    assert.ok(html.includes("You can still go ahead"));
  });
  it("the offer composer (which holds Auto-book) and Directly assign show the warning, and Staffing the badge", () => {
    const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
    assert.match(read("src/components/requests/staffing/OfferComposer.tsx"), /<DoNotBookWarning /);
    assert.match(read("src/components/requests/DirectAssignPanel.tsx"), /<DoNotBookWarning /);
    assert.match(read("src/components/requests/staffing/StaffingPanel.tsx"), /<DoNotBookBadge /);
  });
});
