import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { INTERPRETER_CALENDAR_PATH, calendarAddress, jobCalendarHref, readCalendarAddress } from "@/lib/interpreterCalendarAddress";

/** The interpreter calendar keeps its place in the address, so a trip to a job and Back lands on the same month. */

const from = (query: string) => {
  const params = new URLSearchParams(query);
  return readCalendarAddress((name) => params.get(name));
};

describe("readCalendarAddress", () => {
  it("reads a valid day and view", () => {
    assert.deepEqual(from("date=2027-01-15&view=week"), { dateKey: "2027-01-15", view: "week" });
  });
  it("drops a day that isn't real, an empty one, and an unknown view", () => {
    assert.deepEqual(from("date=2027-13-45&view=year"), { dateKey: null, view: null });
    assert.deepEqual(from("date=&view="), { dateKey: null, view: null });
    assert.deepEqual(from(""), { dateKey: null, view: null });
  });
});

describe("calendarAddress", () => {
  it("writes the day and the view", () => {
    assert.equal(calendarAddress("2027-01-15", "month"), "/interpreter-calendar?date=2027-01-15&view=month");
  });
});

describe("jobCalendarHref", () => {
  it("opens the job's own day in its zone", () => {
    // 07:30 UTC on Jan 16 is still Jan 15 in Los Angeles.
    assert.equal(jobCalendarHref("2027-01-16T07:30:00Z", "America/Los_Angeles"), "/interpreter-calendar?date=2027-01-15");
  });
  it("no readable start: the calendar itself", () => {
    assert.equal(jobCalendarHref(undefined, "America/Los_Angeles"), INTERPRETER_CALENDAR_PATH);
    assert.equal(jobCalendarHref("garbage", "America/Los_Angeles"), INTERPRETER_CALENDAR_PATH);
  });
});
