import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RequestListCard } from "@/components/requests/RequestListCard";
import { mapRequestRow } from "@/lib/mapRequestRow";
import { toListRow } from "@/lib/requestListRow";

/** The Requests list card's setting and SRN lines measured about 2.5:1 in Light (slate-400 on white); slate-500 is 4.76:1. */

(globalThis as { React?: typeof React }).React = React;

describe("RequestListCard text contrast", () => {
  it("draws the setting and SRN lines in slate-500, never slate-400", () => {
    const row = toListRow(
      mapRequestRow(
        { id: "r-1", title: "Job", createdAt: new Date("2027-01-10T17:00:00Z"), status: "booked", billingStatus: null, canceledAt: null, cancelReason: null, clientRequestedCancellation: false, isStateJob: true, travelStartTime: null, travelEndTime: null, serviceCompleted: null, data: { details: { startsAt: "2027-01-10T17:00:00Z", endsAt: "2027-01-10T19:00:00Z" }, setting: "Medical", intake: { odhhSrn: "202788452" }, slotCount: 1 } },
        [],
      ),
    );
    const html = renderToStaticMarkup(React.createElement(RequestListCard, { req: row, currentTime: 0 }));
    assert.match(html, /SRN: 202788452/);
    assert.doesNotMatch(html, /text-slate-400(?![\w-])"?[^>]*>[^<]*(Medical|SRN)/);
    assert.doesNotMatch(html.replace(/<svg[\s\S]*?<\/svg>/g, ""), /<span[^>]*text-slate-400/);
  });
});
