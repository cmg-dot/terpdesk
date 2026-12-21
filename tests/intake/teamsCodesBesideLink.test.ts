import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDraftData } from "@/lib/odhhDraft";
import { parseIntakeEmail } from "@/lib/odhhEmailParser";
import { parseFormExtras } from "@/lib/odhhFormFields";

/**
 * 2026-12-22 audit: three Teams jobs whose "Meeting ID: ... Passcode: ..." sat on the line after the link, outside the Appointment Note and
 * the Comment the parser read (#202788095 on the Address line, #202787964 in the Comment's Teams block, #202787875 under Virtual
 * Meeting/Platform). The link was saved; the ID and passcode were not. Links, IDs and passcodes below are made up.
 */

const LINK = "https://teams.microsoft.com/l/meetup-join/19%3ameeting_ZmFrZQ%40thread.v2/0?context=%7b%22Tid%22%3a%22x%22%7d";

const form = (opts: { location: string[]; comment?: string[]; parking?: string }) =>
  [
    "1. INTERPRETER AGENCY",
    "Service Request #202788095",
    "Requestor Name: Pat Test",
    "Requestor Email: pat.test@dshs.wa.gov",
    "2. ACCOUNT INFORMATION",
    "Billing Organization Name: Test Division",
    "3. APPOINTMENT INFORMATION",
    "Appointment Date: 12/18/2026",
    "Appointment Start Time: 10:00 AM",
    "Appointment End Time: 11:00 AM",
    "Appointment Note:",
    "4. APPOINTMENT LOCATION",
    ...opts.location,
    `Direction & Parking Note: ${opts.parking ?? ""}`,
    "5. CLIENT/EMPLOYEE INFORMATION",
    "Gender: Female",
    "Specific Interpreter Requested:",
    ...(opts.comment ?? ["Comment:"]),
  ].join("\n");

type Draft = { details: Record<string, string | undefined> };
const draftOf = (raw: string): Draft => {
  const parsed = parseIntakeEmail(raw, "Interpreter Request - 12/18/2026 - #202788095");
  return buildDraftData({ parsed, extras: parseFormExtras(raw), srn: parsed.srn, fromEmail: "x@example.invalid", subject: "s", rawContent: raw, contentHash: "h", receivedAt: "2026-12-14T00:00:00.000Z", warnings: [], startsAt: new Date("2026-12-18T18:00:00Z"), endsAt: new Date("2026-12-18T19:00:00Z") }) as unknown as Draft;
};

describe("Teams Meeting ID and Passcode beside the link", () => {
  it("#202788095: the link under Address, the codes on the next line", () => {
    const d = draftOf(form({ location: ["Location: Virtual", "Address:", LINK, "Meeting ID: 240 769 731 352 954 2 Passcode: Ab12Cd34", "Building:", "Floor:", "Room:", "Virtual Meeting/Platform: Teams"] }));
    assert.equal(d.details.meetingLink, LINK);
    assert.equal(d.details.meetingId, "240 769 731 352 954 2");
    assert.equal(d.details.passcode, "Ab12Cd34");
  });

  it("#202787964: a Teams block pasted into the Comment", () => {
    const d = draftOf(form({ location: ["Location: Virtual", "Address: Olympia", "Virtual Meeting/Platform: Teams"], comment: ["Comment: Please join by Teams.", "Microsoft Teams meeting Join:", LINK, "Meeting ID: 293 481 093 639 194 0", "Passcode: Zz329u7f"] }));
    assert.equal(d.details.meetingLink, LINK);
    assert.equal(d.details.meetingId, "293 481 093 639 194 0");
    assert.equal(d.details.passcode, "Zz329u7f");
  });

  it("#202787875: the link under Virtual Meeting/Platform, codes and a dial-in after it", () => {
    const d = draftOf(form({ location: ["Location: Virtual", "Address: Olympia", "Building:", "Floor:", "Room:", "Virtual Meeting/Platform:", LINK, "Meeting ID: 219 912 751 179 960 Passcode: Qr2A7P5E +1 564-999-2000,,123456789# United States"] }));
    assert.equal(d.details.meetingLink, LINK);
    assert.equal(d.details.meetingId, "219 912 751 179 960");
    assert.equal(d.details.passcode, "Qr2A7P5E");
  });

  it("never takes a code from a later section (a door code in the parking note is not the meeting's)", () => {
    const d = draftOf(form({ location: ["Location: Virtual", "Virtual Meeting/Platform:", LINK, "Building:", "Floor:", "Room:"], parking: "Door passcode is 4455" }));
    assert.equal(d.details.meetingLink, LINK);
    assert.equal(d.details.passcode, undefined);
    assert.equal(d.details.meetingId, undefined);
  });

  it("an in-person job with no link takes no codes from anywhere", () => {
    const d = draftOf(form({ location: ["Location: Test Clinic", "Address: 1115 Washington St SE, Olympia, WA 98504", "Meeting ID: 240 769 731 352 954 2 Passcode: Ab12Cd34"] }));
    assert.equal(d.details.meetingLink, undefined);
    assert.equal(d.details.passcode, undefined);
  });
});
