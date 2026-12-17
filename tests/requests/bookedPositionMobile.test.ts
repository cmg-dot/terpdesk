import { before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

/**
 * A booked position's row of actions (the state-job badge, resend, the link buttons, Remove booking or the locked pill) wraps onto
 * more lines on a phone instead of pushing the request page sideways at 390px. The buttons themselves are stubbed: only the row's
 * layout is under test.
 */

(globalThis as { React?: typeof React }).React = React;

const stub = (name: string) => ({ [name]: () => React.createElement("span", { "data-stub": name }, name) });
mock.module("@/components/features/RequestTimesheetButton", { namedExports: stub("RequestTimesheetButton") });
mock.module("@/components/features/VerificationPdfButton", { namedExports: stub("VerificationPdfButton") });
mock.module("@/components/requests/InterpreterLinkButtons", { namedExports: stub("InterpreterLinkButtons") });
mock.module("@/components/requests/ResendDetailsButton", { namedExports: stub("ResendDetailsButton") });
mock.module("@/components/requests/staffing/CollapsiblePreviousOffers", { namedExports: stub("CollapsiblePreviousOffers") });
mock.module("@/components/requests/staffing/AcceptAnswersCallout", { namedExports: stub("AcceptAnswersCallout") });

type BookedPositionType = typeof import("@/components/requests/staffing/BookedPosition").BookedPosition;
type Props = React.ComponentProps<BookedPositionType>;
let BookedPosition: BookedPositionType;
before(async () => {
  ({ BookedPosition } = await import("@/components/requests/staffing/BookedPosition"));
});

const render = (ctx: Partial<Props["ctx"]>) => {
  const props = {
    view: { posIdx: 0, pastOffers: [], assignedInterpreterId: "terp-1", hasHours: false },
    booking: { id: "b1", interpreterName: "Pat Example" },
    ctx: { requestId: "r1", timesheetFlags: {}, isStateJob: true, isCancelled: false, isBookingLocked: false, ...ctx },
    actions: { toast: () => undefined, reloadTimesheetFlags: () => undefined, openRemoveBooking: () => undefined },
  } as unknown as Props;
  return renderToStaticMarkup(React.createElement(BookedPosition, props));
};

/** The class list of the element that directly holds the given stub (its parent row). */
const rowClassAround = (html: string, marker: string): string => {
  const at = html.indexOf(marker);
  assert.ok(at > 0, `${marker} is rendered`);
  const open = html.lastIndexOf('<div class="', at);
  return html.slice(open + '<div class="'.length, html.indexOf('"', open + '<div class="'.length));
};

describe("BookedPosition on a phone", () => {
  it("the actions row wraps (next to Remove booking)", () => {
    const html = render({});
    assert.match(html, /Remove booking/);
    const row = rowClassAround(html, 'data-stub="RequestTimesheetButton"').split(/\s+/);
    assert.ok(row.includes("flex-wrap"), `actions row wraps: ${row.join(" ")}`);
    assert.ok(row.includes("min-w-0"), `actions row may shrink: ${row.join(" ")}`);
  });

  it("the actions row wraps next to the locked pill too", () => {
    const html = render({ isBookingLocked: true, isAppointmentInProgress: false });
    assert.match(html, /Locked · Appointment passed/);
    assert.ok(rowClassAround(html, 'data-stub="RequestTimesheetButton"').split(/\s+/).includes("flex-wrap"));
  });
});
