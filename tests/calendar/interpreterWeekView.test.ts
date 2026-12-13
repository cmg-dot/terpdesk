import { describe, it } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CalendarWeekView } from "@/components/calendar/interpreter/CalendarWeekView";

(globalThis as { React?: typeof React }).React = React;

/** The interpreter's week grid: one scroll box with the day row and the hours frozen, like freeze panes; job blocks are buttons. */

const appt = {
  id: "offer-1",
  start: new Date("2027-01-13T17:00:00Z"),
  end: new Date("2027-01-13T18:30:00Z"),
  startsAt: "2027-01-13T17:00:00Z",
  endsAt: "2027-01-13T18:30:00Z",
  title: "Cardiology follow-up",
  agencyName: "Agency",
};
const html = renderToStaticMarkup(
  React.createElement(CalendarWeekView, {
    currentDate: new Date(2027, 0, 13, 12),
    appointments: [appt],
    busyBlocks: [],
    personalJobs: [],
    zone: "America/Los_Angeles",
    currentTime: Date.parse("2027-01-01T00:00:00Z"),
    onOpenJob: () => undefined,
    onSlotClick: () => undefined,
  }),
);
const tagWith = (attr: string): string => html.match(new RegExp(`<[a-z]+[^>]*${attr}[^>]*>`))?.[0] ?? "";

describe("CalendarWeekView", () => {
  it("one box scrolls both ways", () => {
    assert.match(tagWith("data-week-scroll"), /overflow-auto/);
    assert.ok(!/h-\[800px\][^"]*overflow-y-auto|overflow-y-auto[^"]*h-\[800px\]/.test(html), "the old nested vertical scroller is gone");
  });
  it("the day row is frozen at the top, above the job blocks, on a solid background", () => {
    const header = tagWith("data-week-header");
    for (const cls of ["sticky", "top-0", "z-30", "bg-white"]) assert.match(header, new RegExp(`\\b${cls}\\b`), cls);
  });
  it("the hours are frozen on the left", () => {
    const hours = tagWith("data-week-hours");
    for (const cls of ["sticky", "left-0"]) assert.match(hours, new RegExp(`\\b${cls}\\b`), cls);
  });
  it("a job block is a button named by its title and time", () => {
    const button = html.match(/<button[^>]*data-week-job="offer-1"[^>]*>/)?.[0] ?? "";
    assert.match(button, /type="button"/);
    assert.match(button, /aria-label="Cardiology follow-up, [^"]*9:00/);
  });
});
