import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { clockText, planTravelCheck, readTravelChecks, readTravelLegs, windowForCheck } from "@/lib/travelCheck";
import { parseServiceVerification } from "@/lib/odhhVerificationParser";
import { computeTravelLegs, computeTravelWindows } from "@/lib/verificationTimes";
import type { WallClockLeg } from "@/lib/travelWindows";
import { windowsFromWallClock } from "@/lib/travelWindows";
import { wallClockToUtc } from "@/utils/timezone";

/**
 * Travel legs from the state's hours report (SLICR) whose AM/PM is impossible. Every pair below is a real report from the 2026-12-22
 * audit (times as written; the SRN noted beside it): a leg longer than 12 hours used to be dropped without a word.
 */
const ZONE = "America/Los_Angeles";
const DAY = "2026-11-20";
const leg = (startTime: string, endTime: string): WallClockLeg => ({ startDate: null, startTime, endDate: null, endTime });
const at = (time: string) => new Date(wallClockToUtc(`${DAY}T${time}:00`, ZONE));
const service = (start: string, end: string) => ({ start: at(start), end: at(end) });

describe("travel legs with an impossible AM/PM", () => {
  it("keeps a good leg as travel and turns the impossible return leg into a check (#202786556: 5:00 PM to 6:10 AM)", () => {
    const out = readTravelLegs([leg("08:00", "08:50"), leg("17:00", "06:10")], DAY, ZONE, service("09:00", "17:00"));
    assert.equal(out.windows.length, 1);
    assert.deepEqual(out.checks, [{ date: DAY, writtenStart: "17:00", writtenEnd: "06:10", suggestion: { start: "17:00", end: "18:10" } }]);
  });

  const cases: [string, string, string, { start: string; end: string } | null, string, string][] = [
    ["#202787194: 10:40 AM to 10:55 PM", "10:40", "22:55", null, "10:40", "10:55"],
    ["#202783972: 11:30 AM to 12:30 AM", "11:30", "00:30", null, "11:30", "12:30"],
    ["#202787484: 5:33 AM to 7:40 PM, before an 8:00 AM job", "05:33", "19:40", { start: "08:00", end: "10:15" }, "05:33", "07:40"],
    ["#202783523: 3:15 PM to 5:00 AM", "15:15", "05:00", null, "15:15", "17:00"],
    ["#202788055: 3:00 AM to 4:55 PM, after the service", "03:00", "16:55", { start: "13:00", end: "14:58" }, "15:00", "16:55"],
    ["#202786555: 5:00 AM to 5:45 PM, after a 9-to-5 job", "05:00", "17:45", { start: "09:00", end: "17:00" }, "17:00", "17:45"],
    ["#202787916: 5:00 PM to 5:45 AM", "17:00", "05:45", null, "17:00", "17:45"],
    ["#202786288: 2:30 PM to 2:48 AM", "14:30", "02:48", null, "14:30", "14:48"],
  ];
  for (const [name, start, end, svc, wantStart, wantEnd] of cases) {
    it(`suggests the likely correction for ${name}`, () => {
      const out = readTravelLegs([leg(start, end)], DAY, ZONE, svc ? service(svc.start, svc.end) : null);
      assert.equal(out.windows.length, 0, "never auto-corrected into travel");
      assert.deepEqual(out.checks[0]?.suggestion, { start: wantStart, end: wantEnd });
      assert.equal(out.checks[0]?.writtenStart, start);
      assert.equal(out.checks[0]?.writtenEnd, end);
    });
  }

  it("without the service times, a night-time guess loses to a daytime one (3:00 AM to 4:55 PM reads 3:00 PM to 4:55 PM)", () => {
    const out = readTravelLegs([leg("03:00", "16:55")], DAY, ZONE, null);
    assert.deepEqual(out.checks[0]?.suggestion, { start: "15:00", end: "16:55" });
  });

  it("offers no suggestion when no AM/PM swap reads as a short trip (8:00 AM to 8:00 AM)", () => {
    const out = readTravelLegs([leg("08:00", "08:00")], DAY, ZONE, null);
    assert.equal(out.windows.length, 0);
    assert.equal(out.checks.length, 1);
    assert.equal(out.checks[0].suggestion, null);
  });

  it("leaves a real overnight leg alone (11:00 PM to 12:30 AM is travel, not a check)", () => {
    const out = readTravelLegs([leg("23:00", "00:30")], DAY, ZONE, null);
    assert.equal(out.windows.length, 1);
    assert.equal(out.checks.length, 0);
  });

  it("windowsFromWallClock still returns only the good legs (billing and old callers unchanged)", () => {
    assert.equal(windowsFromWallClock([leg("08:00", "08:50"), leg("17:00", "06:10")], DAY, ZONE).length, 1);
  });
});

describe("staff confirming a check", () => {
  it("turns confirmed wall-clock times into a travel window on the check's day", () => {
    const w = windowForCheck(DAY, "17:00", "18:10", ZONE);
    assert.ok(w);
    assert.equal(Math.round((Date.parse(w.end) - Date.parse(w.start)) / 60000), 70);
    assert.equal(w.start, wallClockToUtc(`${DAY}T17:00:00`, ZONE));
  });

  it("refuses times that are still impossible or unreadable", () => {
    assert.equal(windowForCheck(DAY, "17:00", "06:10", ZONE), null);
    assert.equal(windowForCheck(DAY, "5pm", "18:10", ZONE), null);
    assert.equal(windowForCheck("not-a-day", "17:00", "18:10", ZONE), null);
  });

  it("reads only well-formed checks stored for that timesheet", () => {
    const good = { date: DAY, writtenStart: "17:00", writtenEnd: "06:10", suggestion: { start: "17:00", end: "18:10" } };
    const data = { travelChecks: { "ts-1": [good, { date: DAY }, "junk"], "ts-2": [] } };
    assert.deepEqual(readTravelChecks(data, "ts-1"), [good]);
    assert.deepEqual(readTravelChecks(data, "ts-2"), []);
    assert.deepEqual(readTravelChecks(data, "nope"), []);
    assert.deepEqual(readTravelChecks(null, "ts-1"), []);
  });
});

describe("planTravelCheck (what staff confirming or setting aside a check changes)", () => {
  const check = { date: DAY, writtenStart: "17:00", writtenEnd: "06:10", suggestion: { start: "17:00", end: "18:10" } };
  const out = { start: wallClockToUtc(`${DAY}T08:00:00`, ZONE), end: wallClockToUtc(`${DAY}T08:50:00`, ZONE) };
  const data = { travelWindows: { "ts-1": [out] }, travelChecks: { "ts-1": [check] } };

  it("saving adds the confirmed leg to that timesheet's travel, in time order, and closes the check", () => {
    const plan = planTravelCheck(data, "ts-1", 0, { action: "save", start: "17:00", end: "18:10" }, ZONE);
    assert.ok(plan.ok);
    assert.equal(plan.windows.length, 2);
    assert.equal(plan.windows[0].start, out.start);
    assert.equal(plan.windows[1].start, wallClockToUtc(`${DAY}T17:00:00`, ZONE));
    assert.deepEqual(plan.checks, []);
    assert.ok(plan.added);
  });

  it("setting aside closes the check and adds no travel", () => {
    const plan = planTravelCheck(data, "ts-1", 0, { action: "dismiss" }, ZONE);
    assert.ok(plan.ok);
    assert.deepEqual(plan.windows, [out]);
    assert.deepEqual(plan.checks, []);
    assert.equal(plan.added, null);
  });

  it("refuses times that are still impossible, and a check that is no longer open", () => {
    const bad = planTravelCheck(data, "ts-1", 0, { action: "save", start: "17:00", end: "06:10" }, ZONE);
    assert.equal(bad.ok, false);
    const gone = planTravelCheck(data, "ts-1", 3, { action: "dismiss" }, ZONE);
    assert.equal(gone.ok, false);
    const otherSheet = planTravelCheck(data, "ts-2", 0, { action: "dismiss" }, ZONE);
    assert.equal(otherSheet.ok, false);
  });
});

describe("a whole SLICR report (#202786556's layout, made-up names)", () => {
  it("keeps the good leg as travel and the impossible return leg as a check with its likely correction", () => {
    const report = `SLICR - Assignment Report #202786556
This email is the SERVICE VERIFICATION for the assignment below.
Sign Language Interpreter Service Request Number #202786556
BOOKING Appointment Date and Time: 11/20/2026 9:00:00 AM - 11/20/2026 5:00:00 PM
Interpreter: 603 - Sample Interpreter (CT , CI )
Actual Start Time:09:00 AM
Actual End Time:05:00 PM
Total Actual Minutes:480
Travel Start Time:08:00 AM
Travel End Time:08:50 AM
Travel Start Time:05:00 PM
Travel End Time:06:10 AM
Total Miles:40
Service Complete - Yes`;
    const parsed = parseServiceVerification(report);
    const legs = computeTravelLegs(parsed, wallClockToUtc(`${DAY}T09:00:00`, ZONE), ZONE, service("09:00", "17:00"));
    assert.equal(legs.windows.length, 1);
    assert.deepEqual(legs.checks.map((c) => c.suggestion), [{ start: "17:00", end: "18:10" }]);
    // The old reader (billing, older callers) is unchanged: the good leg only.
    assert.equal(computeTravelWindows(parsed, wallClockToUtc(`${DAY}T09:00:00`, ZONE), ZONE, at("09:00")).length, 1);
  });
});

describe("clockText", () => {
  it("shows a 24-hour clock the way the report writes it", () => {
    assert.deepEqual(["17:00", "06:10", "00:30", "12:05"].map(clockText), ["5:00 PM", "6:10 AM", "12:30 AM", "12:05 PM"]);
  });
});
