import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AcceptOfferDialog } from "@/components/interpreter/AcceptOfferDialog";

(globalThis as { React?: typeof React }).React = React;

const render = (askTravel: boolean): string =>
  renderToStaticMarkup(React.createElement(AcceptOfferDialog, { title: "this job", pending: false, error: null, askTravel, onCancel: () => undefined, onConfirm: () => undefined }));

describe("the app's accept dialog", () => {
  it("asks about travel time when the job allows it (ODHH in person or hybrid)", () => {
    const html = render(true);
    assert.ok(html.includes("Do you need travel time?"));
    assert.ok(html.includes('name="travel"'));
  });
  it("does not mention travel time at all on any other job", () => {
    const html = render(false);
    assert.ok(!/travel/i.test(html), "no travel wording");
    assert.ok(html.includes("Availability note") && html.includes("Accept offer"), "the rest of the dialog is unchanged");
  });
});
