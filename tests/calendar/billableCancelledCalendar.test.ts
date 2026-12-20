import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CalendarDayView } from "@/components/calendar/interpreter/CalendarDayView";
import { CalendarMonthView } from "@/components/calendar/interpreter/CalendarMonthView";
import { CalendarWeekView } from "@/components/calendar/interpreter/CalendarWeekView";
import { CANCELLED_BILLABLE_LABEL, bookedAppointments } from "@/lib/interpreterCalendar";

/**
 * Option B (Josie, 2026-12-20): a billable cancelled booking stays on the interpreter's terpDESK calendar, gray and labelled
 * "Cancelled · billable", and still opens the job; a cancelled booking that is not billable (or has no verdict: voided, returned) does
 * not. A cancelled job is never drawn as "Live now".
 */

(globalThis as { React?: typeof React }).React = React;

const ZONE = "America/Los_Angeles";
// Monday 2026-12-07, 9:00 to 10:00 Pacific.
const STARTS = "2026-12-07T17:00:00.000Z";
const ENDS = "2026-12-07T18:00:00.000Z";
const DURING = Date.parse("2026-12-07T17:30:00Z");
const source = (id: string, status: string, cancellation: { billable: boolean } | null = null) => ({ id, status, title: `Job ${id}`, startsAt: STARTS, endsAt: ENDS, agencyName: "Agency", cancellation });

describe("bookedAppointments with cancelled bookings", () => {
  it("keeps a billable cancelled booking, marked, and leaves out the rest", () => {
    const list = bookedAppointments([
      source("live", "booked"),
      source("billable", "cancelled", { billable: true }),
      source("not-billable", "cancelled", { billable: false }),
      source("no-verdict", "cancelled", null),
      source("withdrawn", "withdrawn", { billable: true }),
    ]);
    assert.deepEqual(list.map((a) => a.id), ["live", "billable"]);
    assert.equal(list[0].cancelledBillable, undefined);
    assert.equal(list[1].cancelledBillable, true);
    assert.equal(CANCELLED_BILLABLE_LABEL, "Cancelled · billable");
  });
});

const views = (appointments: ReturnType<typeof bookedAppointments>) => {
  const props = { currentDate: new Date(2026, 11, 7, 12), appointments, busyBlocks: [], personalJobs: [], zone: ZONE, currentTime: DURING, onOpenJob: () => undefined };
  return {
    month: renderToStaticMarkup(React.createElement(CalendarMonthView, props)),
    week: renderToStaticMarkup(React.createElement(CalendarWeekView, { ...props, onSlotClick: () => undefined })),
    day: renderToStaticMarkup(React.createElement(CalendarDayView, { ...props, onBlockTime: () => undefined })),
  };
};

describe("the calendar views draw a billable cancelled booking", () => {
  it("gray, labelled, never live, in month, week and day", () => {
    const drawn = views(bookedAppointments([source("billable", "cancelled", { billable: true })]));
    for (const [name, html] of Object.entries(drawn)) {
      assert.match(html, /data-cancelled-billable="billable"/, `${name}: marked`);
      assert.match(html, /Cancelled · billable/, `${name}: labelled`);
      assert.doesNotMatch(html, /Live now|Happening now/i, `${name}: never live`);
      assert.doesNotMatch(html, /bg-emerald-600/, `${name}: not the live color`);
    }
  });

  it("a live booking at the same time is still drawn live, and unlabelled", () => {
    const drawn = views(bookedAppointments([source("live", "booked")]));
    for (const [name, html] of Object.entries(drawn)) {
      assert.doesNotMatch(html, /Cancelled · billable/, `${name}: no label`);
      assert.match(html, /Live now|Happening now/i, `${name}: live`);
    }
  });

  it("the cancelled entry still opens the job", () => {
    const opened: string[] = [];
    const props = { currentDate: new Date(2026, 11, 7, 12), appointments: bookedAppointments([source("billable", "cancelled", { billable: true })]), busyBlocks: [], personalJobs: [], zone: ZONE, currentTime: DURING, onOpenJob: (id: string) => opened.push(id) };
    const tree = CalendarDayView({ ...props, onBlockTime: () => undefined }) as React.ReactElement<{ children: unknown }>;
    const find = (node: unknown): { onClick?: () => void } | null => {
      if (Array.isArray(node)) {
        for (const child of node) {
          const hit = find(child);
          if (hit) return hit;
        }
        return null;
      }
      if (!node || typeof node !== "object" || !("props" in node)) return null;
      const props = (node as { props: Record<string, unknown> }).props;
      if (props["data-cancelled-billable"] === "billable") return props as { onClick?: () => void };
      return find(props.children);
    };
    find(tree)?.onClick?.();
    assert.deepEqual(opened, ["billable"]);
  });
});
