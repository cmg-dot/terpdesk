import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { interpreterJobView } from "@/lib/interpreterJobData";
import { meetingCodesFrom, withoutMeetingDetails } from "@/lib/meetingCodes";
import { buildDraftData } from "@/lib/odhhDraft";
import { parseIntakeEmail } from "@/lib/odhhEmailParser";
import { extractStateComment } from "@/lib/odhhEmailSections";
import { parseFormExtras } from "@/lib/odhhFormFields";
import { liftMeetingFromNote } from "@/lib/odhhLocationParse";
import { interpreterComment } from "@/lib/stateComment";
import { splitInterpreterRequest } from "@/lib/interpreterRequestText";

/** The fresh review's findings on the state-form intake fixes (2026-12-14), each pinned before its fix. Made-up people. */

const section5 = (lines: string[]) => ["4. APPOINTMENT LOCATION", "Location: Virtual", "5. CLIENT/EMPLOYEE INFORMATION", "Gender:", ...lines].join("\n");

describe("review fix: the state form's Comment shows only once the interpreter is booked", () => {
  const data = { prepNotes: "Bring the agenda.\n\nComment (state form): Client Jane Doe prefers PIN 538628 on Zoom ID 852 8201 1101.", details: { format: "Virtual" } };
  it("an open offer shows the Appointment Note without the Comment paragraph", () => {
    const offer = interpreterJobView(data, "offer") as { offerNotes: string };
    assert.equal(offer.offerNotes, "Bring the agenda.");
  });
  it("a booked interpreter sees it", () => {
    const booked = interpreterJobView(data, "booked") as { prepNotes: string };
    assert.ok(booked.prepNotes.includes("Comment (state form): Client Jane Doe"));
  });
});

describe("review fix: do-not-book written other ways", () => {
  for (const text of ["Do not book: Michelle Fuller", "Michelle Fuller - do not book", "Michelle Fuller (do not book)", "Michelle Fuller should not be booked", "please do not book michelle fuller", "DNB Michelle Fuller"]) {
    it(text, () => {
      const split = splitInterpreterRequest(text);
      assert.equal(split.requested, null, text);
      assert.equal(split.doNotBook.length, 1, text);
      assert.equal(split.doNotBook[0].toLowerCase(), "michelle fuller", text);
    });
  }
});

describe("review fix: the Comment drops only sentences about booking someone", () => {
  it("keeps 'does not use ASL' and 'No Q&A.'", () => {
    assert.equal(interpreterComment("Client does not use ASL; uses Pro-Tactile. Deaf-Blind. No Q&A.", null), "Comment (state form): Client does not use ASL; uses Pro-Tactile. Deaf-Blind. No Q&A.");
  });
  it("drops a do-not-book in any of its wordings", () => {
    assert.equal(interpreterComment("Michelle Fuller - do not book. Bring the agenda.", null), "Comment (state form): Bring the agenda.");
    assert.equal(interpreterComment("Bring the agenda. Please don't send Michelle.", null), "Comment (state form): Bring the agenda.");
  });
  it("Josie's passcode sentence goes whole, with no stray word", () => {
    assert.equal(interpreterComment("Bring the agenda. The passcode for the Zoom link is 538628.", null), "Comment (state form): Bring the agenda.");
    assert.equal(withoutMeetingDetails("CIEP meetings - resources https://zoom.us/j/1"), "CIEP meetings - resources");
  });
});

describe("review fix: the Comment stops before the client's numbers", () => {
  it("a Provider One / WA # or date of birth line below it is not part of it", () => {
    assert.equal(extractStateComment(section5(["Comment: Bring agenda.", "Provider One #123456789WA"])), "Bring agenda.");
    assert.equal(extractStateComment(section5(["Comment: Bring agenda.", "DOB 05/09/1991"])), "Bring agenda.");
    assert.equal(extractStateComment(section5(["Comment: Bring agenda and", "the handouts from last week."])), "Bring agenda and the handouts from last week.");
  });
});

describe("review fix: only the form's own Location line counts", () => {
  it("a quoted older form's Location link does not make an in-person job virtual", () => {
    const raw = [
      "Service Request #202788700", "3. APPOINTMENT INFORMATION", "Appointment Date: 12/18/2026", "Appointment Start Time: 10:00 AM", "Appointment End Time: 11:00 AM",
      "4. APPOINTMENT LOCATION", "Location:", "Address: 1115 Washington St SE, Olympia, WA 98504", "Virtual Meeting/Platform:",
      "5. CLIENT/EMPLOYEE INFORMATION", "Gender:", "", "---------- Original Message ----------", "4. APPOINTMENT LOCATION", "Location:", "https://zoom.us/j/111222333",
    ].join("\n");
    const parsed = parseIntakeEmail(raw, "Interpreter Request - 12/18/2026 - #202788700");
    assert.equal(parsed.meetingLink, null);
    assert.equal(parsed.format, "in_person");
  });
});

describe("review fix: passcodes", () => {
  it("a letters-only passcode after a colon is read again (the parking-note lift)", () => {
    assert.equal(meetingCodesFrom("Zoom ID: 852 8201 1101 Passcode: XyzAbc").passcode, "XyzAbc");
    assert.equal(liftMeetingFromNote("Join https://zoom.us/j/123456789 Passcode: XyzAbc")?.passcode, "XyzAbc");
  });
  it("never a door code, a phone number, an ordinal or a placeholder", () => {
    for (const text of ["Door passcode is 4455#", "Gate password: 1234", "Password: 360-555-0100", "Password for the 2nd session: 445566", "Passcode: none", "Passcode: sent separately"]) {
      const got = meetingCodesFrom(text).passcode;
      assert.ok(got === null || got === "445566", `${text} -> ${got}`);
    }
    assert.equal(meetingCodesFrom("Password for the 2nd session: 445566").passcode, "445566");
  });
  it("a door code on a job with a link stays out of the meeting fields", () => {
    const raw = ["Service Request #202788701", "3. APPOINTMENT INFORMATION", "Appointment Date: 12/18/2026", "Appointment Start Time: 10:00 AM", "Appointment End Time: 11:00 AM",
      "Appointment Note: Door passcode is 4455#", "4. APPOINTMENT LOCATION", "Location: Virtual", "Virtual Meeting/Platform: https://zoom.us/j/111222333", "5. CLIENT/EMPLOYEE INFORMATION", "Gender:"].join("\n");
    const parsed = parseIntakeEmail(raw, "s");
    const d = buildDraftData({ parsed, extras: parseFormExtras(raw), srn: parsed.srn, fromEmail: "x@example.invalid", subject: "s", rawContent: raw, contentHash: "h", receivedAt: "2026-12-14T00:00:00.000Z", warnings: [], startsAt: new Date("2026-12-18T18:00:00Z"), endsAt: new Date("2026-12-18T19:00:00Z") }) as unknown as { details: Record<string, string> };
    assert.equal(d.details.passcode, undefined);
  });
});
