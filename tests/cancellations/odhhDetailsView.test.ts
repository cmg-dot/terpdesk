import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** The interpreter's billable cancelled State job: the ODHH Verification Form's fields, ready to copy across. */

(globalThis as { React?: typeof React }).React = React;

let OdhhCancellationDetails: typeof import("@/components/interpreter/jobs/OdhhCancellationDetails").OdhhCancellationDetails;
before(async () => {
  ({ OdhhCancellationDetails } = await import("@/components/interpreter/jobs/OdhhCancellationDetails"));
});

const job = { startsAt: "2026-11-20T17:00:00.000Z", endsAt: "2026-11-20T18:00:00.000Z", timeZone: "America/Los_Angeles" };
const render = (report: { srn: string | null; place: string; cancelledBy: "Client" | null }) =>
  renderToStaticMarkup(React.createElement(OdhhCancellationDetails, { job, report })).replace(/&#x27;/g, "'");

describe("OdhhCancellationDetails", () => {
  it("lists the date, the scheduled times, the place, the Service Request ID and who cancelled", () => {
    const html = render({ srn: "202787460", place: "Seattle Children's Hospital · Ocean 8 · 4800 Sand Point Way NE", cancelledBy: "Client" });
    assert.match(html, /For the ODHH Verification Form/);
    assert.match(html, /<dt[^>]*>Date<\/dt><dd[^>]*>FRI, NOV 20<\/dd>/);
    assert.match(html, /<dt[^>]*>Scheduled time<\/dt><dd[^>]*>9:00 AM - 10:00 AM PST<\/dd>/);
    assert.match(html, /<dt[^>]*>Location<\/dt><dd[^>]*>Seattle Children's Hospital · Ocean 8 · 4800 Sand Point Way NE<\/dd>/);
    assert.match(html, /Service Request ID<\/dt><dd[^>]*><span[^>]*><span[^>]*>202787460<\/span>/);
    assert.match(html, /title="Copy Service Request ID"/);
    assert.match(html, /<dt[^>]*>Cancelled by<\/dt><dd[^>]*>Client<\/dd>/);
  });

  it("says when who cancelled, or the SRN, is not on record", () => {
    const html = render({ srn: null, place: "Zoom (Virtual)", cancelledBy: null });
    assert.match(html, /Cancelled by<\/dt><dd[^>]*>Not recorded\. Ask the agency\.<\/dd>/);
    assert.match(html, /Service Request ID<\/dt><dd[^>]*>Not recorded\. Ask the agency\.<\/dd>/);
    assert.ok(!html.includes("Copy Service Request ID"));
  });
});
