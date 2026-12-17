import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** The "State Job: Hours managed via ODHH" badge on a booked position reads at 4.5:1 or better in Light (gray-500 on gray-100 was 4.39). */

(globalThis as { React?: typeof React }).React = React;
mock.module("@/app/actions/dispatchTimesheet", { namedExports: { dispatchTimesheet: async () => ({ success: true }) } });

type ButtonType = typeof import("@/components/features/RequestTimesheetButton").RequestTimesheetButton;
let RequestTimesheetButton: ButtonType;
before(async () => {
  ({ RequestTimesheetButton } = await import("@/components/features/RequestTimesheetButton"));
});

describe("state job badge", () => {
  it("uses gray-600 text on its gray-100 pill", () => {
    const props = { requestId: "r1", interpreterId: "t1", assignmentId: "a1", startTime: "", endTime: "", timezone: "America/Los_Angeles", isStateJob: true } as unknown as React.ComponentProps<ButtonType>;
    const html = renderToStaticMarkup(React.createElement(RequestTimesheetButton, props));
    assert.match(html, /State Job: Hours managed via ODHH/);
    const classes = (html.match(/class="([^"]*)"/)?.[1] ?? "").split(/\s+/);
    assert.ok(classes.includes("bg-gray-100") && classes.includes("text-gray-600"), classes.join(" "));
    assert.ok(!classes.includes("text-gray-500"));
  });
});
