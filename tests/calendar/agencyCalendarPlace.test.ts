import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AGENCY_CALENDAR_PATH, agencyCalendarAddress, placeToRestore, readSavedPlace, savedPlaceText } from "@/lib/agencyCalendarPlace";

/**
 * The agency calendar remembers its month and view (Josie, 2026-12-18): pick January, open a job, come back to the Calendar and it is
 * still January. The address keeps it for Back; the tab's session storage keeps it for the sidebar link, which opens a bare /calendar.
 */

describe("agencyCalendarAddress", () => {
  it("writes the day and the view on /calendar", () => {
    assert.equal(AGENCY_CALENDAR_PATH, "/calendar");
    assert.equal(agencyCalendarAddress("2027-01-15", "week"), "/calendar?date=2027-01-15&view=week");
  });
});

describe("readSavedPlace", () => {
  it("reads back what savedPlaceText wrote", () => {
    assert.deepEqual(readSavedPlace(savedPlaceText("2027-01-15", "day")), { dateKey: "2027-01-15", view: "day" });
  });
  it("answers null for nothing saved, unreadable text, a day that isn't real or an unknown view", () => {
    assert.equal(readSavedPlace(null), null);
    assert.equal(readSavedPlace("{not json"), null);
    assert.equal(readSavedPlace(JSON.stringify({ dateKey: "2027-13-45", view: "month" })), null);
    assert.equal(readSavedPlace(JSON.stringify({ dateKey: "2027-01-15", view: "year" })), null);
    assert.equal(readSavedPlace(JSON.stringify(["2027-01-15", "month"])), null);
  });
});

describe("placeToRestore", () => {
  const saved = { dateKey: "2027-01-15", view: "week" as const };
  const bare = { dateKey: null, view: null };

  it("a bare /calendar goes back to the saved day and view", () => {
    assert.deepEqual(placeToRestore(bare, saved), saved);
  });
  it("an address that names a day wins (Back, or View in calendar from a job): nothing to restore", () => {
    assert.equal(placeToRestore({ dateKey: "2026-12-03", view: null }, saved), null);
    assert.equal(placeToRestore({ dateKey: "2026-12-03", view: "day" }, saved), null);
  });
  it("an address with only a view keeps that view and restores the saved day", () => {
    assert.deepEqual(placeToRestore({ dateKey: null, view: "day" }, saved), { dateKey: "2027-01-15", view: "day" });
  });
  it("nothing saved (a new tab, or Today was the last place) leaves the calendar on today", () => {
    assert.equal(placeToRestore(bare, null), null);
  });
});
