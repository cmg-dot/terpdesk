import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatSpan, summarizeAvailability } from "@/lib/availabilitySummary";
import type { AvailabilityInputs, DayAvailability } from "@/lib/availabilitySummary";

/**
 * Weekly hours are wall-clock minutes, so commitments and "time already past" must be too, including on the two nights the clocks
 * change. America/Los_Angeles in 2027: forward on March 14 (2 AM becomes 3 AM, 10:00 UTC), back on November 7 (2 AM becomes 1 AM,
 * 09:00 UTC).
 */

const ZONE = "America/Los_Angeles";
const MIDNIGHT: Record<string, string> = { "2027-03-07": "2027-03-07T08:00:00Z", "2027-03-14": "2027-03-14T08:00:00Z", "2027-11-07": "2027-11-07T07:00:00Z" };
const everyDay = (startMinute: number, endMinute: number) => [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMinute, endMinute }));
const span = (from: string, to: string) => ({ requestId: "r", startsAt: new Date(from), endsAt: new Date(to) });

interface Case {
  date: string;
  hours?: [number, number];
  booked?: [string, string];
  busy?: [string, string];
  now?: string;
}

const dayOf = (c: Case): DayAvailability => {
  const input: AvailabilityInputs = {
    timeZone: ZONE,
    rules: everyDay(...(c.hours ?? [540, 1020])),
    exceptions: [],
    busy: c.busy ? [span(...c.busy)] : [],
    booked: c.booked ? [span(...c.booked)] : [],
  };
  const [day] = summarizeAvailability(input, new Date(c.now ?? MIDNIGHT[c.date]), 1);
  assert.equal(day.date, c.date);
  return day;
};
const free = (c: Case): string => dayOf(c).free.map((s) => `${s.start}-${s.end}`).join(",") || "none";

describe("a commitment blocks the wall-clock time it covers", () => {
  it("on an ordinary day", () => {
    assert.equal(free({ date: "2027-03-07", booked: ["2027-03-07T17:00:00Z", "2027-03-07T18:00:00Z"] }), "600-1020");
  });
  it("on the day the clocks go forward", () => {
    assert.equal(free({ date: "2027-03-14", booked: ["2027-03-14T16:00:00Z", "2027-03-14T17:00:00Z"] }), "600-1020");
  });
  it("on the day the clocks go back", () => {
    assert.equal(free({ date: "2027-11-07", booked: ["2027-11-07T17:00:00Z", "2027-11-07T18:00:00Z"] }), "600-1020");
  });
  it("across the missing hour", () => {
    assert.equal(free({ date: "2027-03-14", hours: [0, 360], busy: ["2027-03-14T09:30:00Z", "2027-03-14T10:30:00Z"] }), "0-90,210-360");
  });
});

describe("the repeated hour is blocked for both passes", () => {
  const busy = (from: string, to: string) => free({ date: "2027-11-07", hours: [0, 360], busy: [`2027-11-07T${from}:00Z`, `2027-11-07T${to}:00Z`] });
  it("a span across the change covers the whole repeated hour", () => assert.equal(busy("08:30", "09:15"), "0-60,120-360"));
  it("a span inside the first pass blocks that wall time", () => assert.equal(busy("08:15", "08:45"), "0-75,105-360"));
  it("a span ending at the change blocks up to 2 AM", () => assert.equal(busy("08:30", "09:00"), "0-90,120-360"));
  it("a long span runs from its first to its last wall time", () => assert.equal(busy("07:30", "11:00"), "0-30,180-360"));
});

describe("whole days and several days", () => {
  it("an all-day block leaves nothing on either change day", () => {
    assert.equal(free({ date: "2027-03-14", hours: [0, 1440], busy: ["2027-03-14T08:00:00Z", "2027-03-15T07:00:00Z"] }), "none");
    assert.equal(free({ date: "2027-11-07", hours: [0, 1440], busy: ["2027-11-07T07:00:00Z", "2027-11-08T08:00:00Z"] }), "none");
  });
  it("busy time over several days is taken from every day it touches", () => {
    // June 1, 10 PM to June 3, 2 AM local.
    const days = summarizeAvailability(
      { timeZone: ZONE, rules: everyDay(0, 1440), exceptions: [], busy: [span("2027-06-02T05:00:00Z", "2027-06-03T09:00:00Z")], booked: [] },
      new Date("2027-06-01T07:00:00Z"),
      3,
    );
    assert.deepEqual(days.map((d) => d.free), [[{ start: 0, end: 1320 }], [], [{ start: 120, end: 1440 }]]);
  });
});

describe("time already past today", () => {
  it("at noon on both change days", () => {
    assert.equal(free({ date: "2027-03-14", now: "2027-03-14T19:00:00Z" }), "720-1020");
    assert.equal(free({ date: "2027-11-07", now: "2027-11-07T20:00:00Z" }), "720-1020");
  });
  it("in the first pass of the repeated hour", () => assert.equal(free({ date: "2027-11-07", hours: [0, 360], now: "2027-11-07T08:30:00Z" }), "90-360"));
  it("in the second pass, the whole repeated hour counts as past", () => assert.equal(free({ date: "2027-11-07", hours: [0, 360], now: "2027-11-07T09:10:00Z" }), "120-360"));
  it("part of a minute counts as gone", () => assert.equal(free({ date: "2027-03-07", now: "2027-03-07T20:00:30Z" }), "721-1020"));
});

/** Chile and Cuba change their clocks at midnight, so a day can start at 1 AM, or midnight can come twice. */
describe("where the clocks change at midnight", () => {
  const days = (zone: string, now: string, count: number, from: string, to: string) =>
    summarizeAvailability({ timeZone: zone, rules: everyDay(0, 1440), exceptions: [], busy: [span(from, to)], booked: [] }, new Date(now), count);
  const shown = (list: DayAvailability[]) => list.map((d) => `${d.date} ${d.free.map((s) => `${s.start}-${s.end}`).join(",") || "none"}`);

  it("Santiago, midnight skipped: busy time overnight is taken from both days", () => {
    // September 5, 8 PM to September 6, 10 AM local.
    const list = days("America/Santiago", "2026-09-05T04:00:00Z", 2, "2026-09-06T00:00:00Z", "2026-09-06T13:00:00Z");
    assert.deepEqual(shown(list), ["2026-09-05 0-1200", "2026-09-06 600-1440"]);
    assert.deepEqual(list.map((d) => d.label), ["Sat, Sep 5", "Sun, Sep 6"]);
  });
  it("Santiago, midnight skipped: the hours already gone today are gone", () => {
    const list = days("America/Santiago", "2026-09-06T13:00:00Z", 1, "2026-09-01T00:00:00Z", "2026-09-01T01:00:00Z");
    assert.deepEqual(shown(list), ["2026-09-06 600-1440"]);
  });
  it("Havana, midnight skipped: an all-day block takes its own day only", () => {
    const list = days("America/Havana", "2026-03-07T05:00:00Z", 2, "2026-03-08T05:00:00Z", "2026-03-09T04:00:00Z");
    assert.deepEqual(shown(list), ["2026-03-07 0-1440", "2026-03-08 none"]);
  });
  it("Havana, midnight twice: busy time overnight is taken from both days", () => {
    // October 31, 10 PM to November 1, 2 AM local.
    const list = days("America/Havana", "2026-10-31T04:00:00Z", 2, "2026-11-01T02:00:00Z", "2026-11-01T07:00:00Z");
    assert.deepEqual(shown(list), ["2026-10-31 0-1320", "2026-11-01 120-1440"]);
  });
  it("Havana, midnight twice: the first pass of the hour belongs to the new day", () => {
    const list = days("America/Havana", "2026-10-31T04:00:00Z", 2, "2026-11-01T04:00:00Z", "2026-11-01T04:45:00Z");
    assert.deepEqual(shown(list), ["2026-10-31 0-1440", "2026-11-01 45-1440"]);
  });
});

describe("a commitment with an unreadable time", () => {
  it("is ignored here, as before, and never throws (callers that must hide times check first)", () => {
    for (const bad of [["nonsense", "2027-03-07T18:00:00Z"], ["2027-03-07T17:00:00Z", "nonsense"]] as [string, string][]) {
      assert.equal(free({ date: "2027-03-07", booked: bad }), "540-1020");
    }
  });
});

describe("naming a whole day", () => {
  it("midnight to midnight is All day on 23 and 25 hour days; 11 PM is not", () => {
    for (const date of ["2027-03-14", "2027-11-07"]) {
      const day = dayOf({ date, hours: [0, 1440] });
      assert.equal(formatSpan({ start: 0, end: 1440 }, day), "All day", date);
      assert.notEqual(formatSpan({ start: 0, end: 1380 }, day), "All day", date);
    }
  });
});
