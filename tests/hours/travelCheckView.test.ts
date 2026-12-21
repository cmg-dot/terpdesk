import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mergeHoursRecords } from "@/utils/hoursReviewRecords";
import type { ServiceRecord } from "@/utils/hoursReviewRecords";
import type { SubmittedTimesheet } from "@/app/actions/getSubmittedTimesheets";

/** Hours review shows "Check travel times" on a record whose state report has a travel leg with an impossible AM/PM. */

(globalThis as { React?: typeof React }).React = React;

let TravelCheckPanel: typeof import("@/components/features/hours-review/TravelCheckPanel").TravelCheckPanel;
let RecordSummaryRow: typeof import("@/components/features/hours-review/RecordSummaryRow").RecordSummaryRow;
before(async () => {
  ({ TravelCheckPanel } = await import("@/components/features/hours-review/TravelCheckPanel"));
  ({ RecordSummaryRow } = await import("@/components/features/hours-review/RecordSummaryRow"));
});

const SHEET = "5b0e8f7e-1c2d-4e3f-8a9b-0c1d2e3f4a5b";
const CHECK = { date: "2026-11-20", writtenStart: "17:00", writtenEnd: "06:10", suggestion: { start: "17:00", end: "18:10" } };
const NO_GUESS = { date: "2026-11-20", writtenStart: "08:00", writtenEnd: "08:00", suggestion: null };

function recordWith(checks: unknown[] | undefined): ServiceRecord {
  const request = { id: "e1", title: "T", status: "awaiting_review", startsAt: "2026-11-20T17:00:00.000Z", endsAt: "2026-11-21T01:00:00.000Z", isStateJob: true, canceledAt: null, offers: [], details: { timeZone: "America/Los_Angeles" }, data: { intake: { program: "WA ODHH" }, hoursSubmissions: { 1: { timesheetId: SHEET, status: "awaiting_review" } }, ...(checks ? { travelChecks: { [SHEET]: checks } } : {}) } };
  const sheet = { timesheetId: SHEET, requestId: "e1", title: "T", reference: "SRN #202786556", interpreterName: "Sample", status: "submitted", isOdhh: true, isVirtual: false, travelLegs: [] } as unknown as SubmittedTimesheet;
  return mergeHoursRecords({ localRecords: [], requests: [request], timesheets: [sheet] })[0];
}
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/&#x27;/g, "'");

describe("Check travel times in Hours review", () => {
  it("carries the open checks onto the record, and none when there are none", () => {
    assert.deepEqual(recordWith([CHECK]).travelChecks, [CHECK]);
    assert.equal(recordWith(undefined).travelChecks, undefined);
  });

  it("shows the written times, the likely correction prefilled, and both choices", () => {
    const out = html(React.createElement(TravelCheckPanel, { record: recordWith([CHECK, NO_GUESS]), onUpdate: () => undefined }));
    assert.match(out, /Check travel times/);
    assert.match(out, /The report says <strong[^>]*>5:00 PM to 6:10 AM<\/strong>, which cannot be one trip\. Likely: <strong[^>]*>5:00 PM to 6:10 PM<\/strong>\./);
    assert.match(out, /type="time"[^>]*value="17:00"/);
    assert.match(out, /type="time"[^>]*value="18:10"/);
    assert.match(out, /Save travel/);
    assert.match(out, /Leave it out/);
    assert.match(out, /8:00 AM to 8:00 AM<\/strong>, which cannot be one trip\. Enter the right times, or leave this leg out\./);
  });

  it("renders nothing without checks, and the summary row flags the record only when it has some", () => {
    assert.equal(html(React.createElement(TravelCheckPanel, { record: recordWith(undefined), onUpdate: () => undefined })), "");
    const row = (r: ServiceRecord) => html(React.createElement(RecordSummaryRow, { record: r, expanded: false, onToggle: () => undefined, panelId: "p" }));
    assert.match(row(recordWith([CHECK])), /data-travel-check-chip=""[^>]*>.*Check travel times/);
    assert.ok(!row(recordWith(undefined)).includes("data-travel-check-chip"));
  });
});
