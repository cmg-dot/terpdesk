import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OverdueItem } from "@/components/interpreter/HoursOverdueBanner";

/** The "Hours overdue" banner names a billable cancellation as one, and points at its form (Option B, 2026-12-20). */

(globalThis as { React?: typeof React }).React = React;
const base = { offerId: "o-1", endsAt: "2026-11-20T18:00:00Z", dueAt: "2026-11-24T18:00:00Z" };
const render = (item: Parameters<typeof OverdueItem>[0]["item"]) => renderToStaticMarkup(React.createElement(OverdueItem, { item }));

describe("OverdueItem", () => {
  it("a regular booking keeps its wording and buttons", () => {
    assert.match(render({ ...base, isStateJob: false, cancelled: false }), /Assignment on Fri, Nov 20: due .*Submit hours/);
    assert.match(render({ ...base, isStateJob: true, cancelled: false }), /ODHH Verification Form/);
  });

  it("a billable cancellation says so; State points at the ODHH form, any other job at the cancellation form", () => {
    const state = render({ ...base, isStateJob: true, cancelled: true });
    assert.match(state, /Cancelled assignment on Fri, Nov 20 \(billable\): form due/);
    assert.match(state, /AssignmentReport\.aspx/);
    const other = render({ ...base, isStateJob: false, cancelled: true });
    assert.match(other, /Submit cancellation form/);
    assert.match(other, /href="\/jobs\/o-1"/);
  });
});
