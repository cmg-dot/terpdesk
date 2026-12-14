import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { showsMeetingFields } from "@/components/requests/VirtualMeetingFields";
import { isStreetAddress } from "@/lib/jobPlace";
import { resolveJobFormat } from "@/lib/jobFormat";
import { meetingCodesFrom } from "@/lib/meetingCodes";
import { buildDraftData } from "@/lib/odhhDraft";
import { parseIntakeEmail } from "@/lib/odhhEmailParser";
import { parseFormExtras } from "@/lib/odhhFormFields";
import { liftMeetingFromNote } from "@/lib/odhhLocationParse";

/**
 * Josie's two WA ODHH requests (2026-12-14, made-up people): #202788452 (the Zoom link on the Location line, a city-only Address, the link
 * again in the Comment) and #202788554 (the passcode in the Comment, "Please do not book ..." as the requested interpreter).
 */

const URL_A = "https://dshs-telehealth.zoom.us/j/85282011101?pwd=3b4ilJAhffa7KH8vxNxGuJ7SMM4UNh.1";
const URL_A_COMMENT = "https://dshs-telehealth.zoom.us/j/85282011101?pwd=bLTGcImzsQi7Q0cGiOB3Wjl0YaayAH.1";
const URL_B = "https://olympic.zoom.us/j/96547465025?pwd=bLTGcImzsQi7Q0cGiOB3Wjl0YaayAH.1";
const CITY = "Lacey Lacey, Washington 98503";

const form = (srn: string, opts: { note?: string; location: string[]; requested?: string; comment?: string[] }) =>
  [
    "1. INTERPRETER AGENCY",
    `Service Request #${srn}`,
    "Requestor Name: Pat Test",
    "Requestor Email: pat.test@dshs.wa.gov",
    "2. ACCOUNT INFORMATION",
    "Billing Organization Name: - DVR - DVR Access for Employees",
    "3. APPOINTMENT INFORMATION",
    "Appointment Date: 12/18/2026",
    "Appointment Start Time: 10:00 AM",
    "Appointment End Time: 11:00 AM",
    "Appointment Setting: CLIENT MEETING",
    `Appointment Note: ${opts.note ?? ""}`,
    "4. APPOINTMENT LOCATION",
    ...opts.location,
    "Public - No",
    "Mixed Group - No",
    "Direction & Parking Note:",
    "5. CLIENT/EMPLOYEE INFORMATION",
    "Gender: Female",
    "Hearing Identity: Deaf",
    `Specific Interpreter Requested: ${opts.requested ?? ""}`,
    "Interpreter Gender:",
    "",
    ...(opts.comment ?? []),
  ].join("\n");

type Draft = { details: Record<string, string>; onsite: Record<string, string>; intake: Record<string, unknown>; prepNotes?: string; privateNotes?: string };
const draftOf = (raw: string): Draft => {
  const parsed = parseIntakeEmail(raw, "Interpreter Request - 12/18/2026 - #202788452");
  return buildDraftData({ parsed, extras: parseFormExtras(raw), srn: parsed.srn, fromEmail: "x@example.invalid", subject: "s", rawContent: raw, contentHash: "h", receivedAt: "2026-12-14T00:00:00.000Z", warnings: [], startsAt: new Date("2026-12-18T18:00:00Z"), endsAt: new Date("2026-12-18T19:00:00Z") }) as unknown as Draft;
};

const caseA = (location: string[]) =>
  form("202788452", {
    location: [...location, `Address: ${CITY}`, "Building:", "Floor:", "Room:", "Virtual Meeting/Platform:"],
    comment: [`Comment: CIEP meetings - emergency preparedness, natural disasters, resources ${URL_A_COMMENT}`],
  });
const caseB = () =>
  form("202788554", {
    location: ["Location: Virtual", "Address:", `Virtual Meeting/Platform: ${URL_B}`],
    requested: "Please do not book Michelle Fuller.",
    comment: ["Comment: The passcode for the Zoom link is 538628."],
  });

describe("Case A (#202788452): a meeting link as the Location", () => {
  const variants: Record<string, string[]> = {
    "on the Location line": [`Location: ${URL_A}`],
    "on the line below Location": ["Location:", URL_A],
    "inside <...>": [`Location: <${URL_A}>`],
  };
  for (const [name, location] of Object.entries(variants)) {
    it(`is a virtual job with the Location's link (${name})`, () => {
      const d = draftOf(caseA(location));
      assert.equal(d.details.format, "Virtual");
      assert.equal(d.details.meetingLink, URL_A, "the Location's link, not the Comment's");
      assert.equal(d.onsite.address, CITY);
      assert.equal(resolveJobFormat(d).kind, "virtual");
    });
  }
  it("a job saved In person with a link and only a city is Virtual, not Hybrid; a street address still makes it Hybrid", () => {
    const saved = (address: string) => ({ details: { format: "In person", meetingLink: URL_A }, onsite: { venue: "", address } });
    assert.equal(resolveJobFormat(saved(CITY)).kind, "virtual");
    assert.equal(resolveJobFormat(saved("1115 Washington St SE, Olympia, WA 98504")).kind, "hybrid");
    assert.equal(resolveJobFormat({ details: { format: "In person", meetingLink: URL_A }, onsite: { address: CITY, room: "4B" } }).kind, "hybrid");
  });
  it("the Comment reaches the interpreter's Appointment notes without its link, and stays in the private notes", () => {
    const d = draftOf(caseA([`Location: ${URL_A}`]));
    assert.ok(d.prepNotes?.includes("Comment (state form): CIEP meetings - emergency preparedness, natural disasters, resources"), d.prepNotes);
    assert.ok(!d.prepNotes?.includes("zoom.us"));
    assert.ok(d.privateNotes?.includes("CIEP meetings"));
  });
});

describe("isStreetAddress", () => {
  it("needs a number that is not the ZIP", () => {
    for (const street of ["1115 Washington St SE, Olympia, WA 98504", "601 SE 117th Ave", "PO Box 12, Lacey, WA 98503"]) assert.equal(isStreetAddress(street), true, street);
    for (const city of [CITY, "Lacey, WA", "Olympia, Washington 98504-1234", ""]) assert.equal(isStreetAddress(city), false, city);
  });
});

describe("Case B (#202788554): the passcode in the Comment", () => {
  const d = draftOf(caseB());
  it("fills the passcode next to the link", () => {
    assert.equal(d.details.meetingLink, URL_B);
    assert.equal(d.details.passcode, "538628");
  });
  it("a Comment that only held the passcode adds nothing to the interpreter's notes (an open offer never shows it)", () => {
    assert.ok(!(d.prepNotes ?? "").includes("538628"));
    assert.ok(!(d.prepNotes ?? "").includes("Comment (state form)"));
  });
  it("the do-not-book line never reaches the interpreter's notes", () => {
    assert.ok(!(d.prepNotes ?? "").includes("Michelle Fuller"));
    assert.ok(d.privateNotes?.includes("Please do not book Michelle Fuller."), "section 5 stays private as written");
  });
});

describe("meetingCodesFrom: the value must hold a digit", () => {
  it("reads the usual ways a passcode and meeting ID are written", () => {
    assert.equal(meetingCodesFrom("The passcode for the Zoom link is 538628.").passcode, "538628");
    assert.equal(meetingCodesFrom("Passcode: 538628").passcode, "538628");
    assert.equal(meetingCodesFrom("Password: abc123").passcode, "abc123");
    const both = meetingCodesFrom("Meeting ID: 852 8201 1101 Passcode: 7xQ2");
    assert.deepEqual([both.meetingId, both.passcode], ["852 8201 1101", "7xQ2"]);
  });
  it("never takes a word", () => {
    for (const text of ["The passcode for this meeting will be sent later.", "Passcode for the call", "password is required", ""]) assert.equal(meetingCodesFrom(text).passcode, null, text);
  });
  it("the note lift no longer takes 'for' as a passcode", () => {
    assert.equal(liftMeetingFromNote("Join https://zoom.us/j/123456789 passcode for the call is 4455")?.passcode, "4455");
  });
});

describe("the Comment copy", () => {
  const withComment = (comment: string, note = "") =>
    draftOf(form("202788600", { note, location: ["Location: Virtual", `Virtual Meeting/Platform: ${URL_B}`], comment: [`Comment: ${comment}`] }));
  it("a Comment that repeats the Appointment Note is not added twice", () => {
    assert.equal(withComment("Bring the agenda.", "Bring the agenda.").prepNotes, "Bring the agenda.");
  });
  it("a sentence asking not to book someone is left out, the rest is kept", () => {
    const notes = withComment("Please do not book Michelle Fuller. Bring the agenda.").prepNotes ?? "";
    assert.ok(notes.includes("Comment (state form): Bring the agenda."), notes);
    assert.ok(!notes.includes("Michelle"));
  });
  it("the contractor-only rule line is never a Comment", () => {
    const raw = form("202788601", { location: ["Location: Virtual", `Virtual Meeting/Platform: ${URL_B}`], comment: ["Comment: ======================== CONTRACTOR ONLY ===="] });
    assert.ok(!(draftOf(raw).prepNotes ?? "").includes("Comment (state form)"));
  });
  it("a virtual form with no link anywhere else takes the Comment's meeting link", () => {
    const raw = form("202788602", { location: ["Location: Virtual", "Address:", "Virtual Meeting/Platform:"], comment: [`Comment: Join here ${URL_A_COMMENT} Passcode: 9911`] });
    const d = draftOf(raw);
    assert.equal(d.details.meetingLink, URL_A_COMMENT);
    assert.equal(d.details.passcode, "9911");
  });
});

describe("the staff edit form's Virtual meeting section", () => {
  it("shows for Virtual or Hybrid, or when the job had a saved link, ID or passcode", () => {
    assert.equal(showsMeetingFields("Virtual", false), true);
    assert.equal(showsMeetingFields("Hybrid — in person and virtual", false), true);
    assert.equal(showsMeetingFields("Hybrid", false), true);
    assert.equal(showsMeetingFields("In person", true), true);
    assert.equal(showsMeetingFields("In person", false), false);
  });
  it("the edit page uses it, with the saved values taken when the form loads", () => {
    const edit = readFileSync(join(process.cwd(), "src/app/(dashboard)/requests/[id]/edit/page.tsx"), "utf8");
    assert.match(edit, /showsMeetingFields\(formData\.modality, hadSavedMeeting\)/);
    assert.ok(!/\{isVirtualFormat\(formData\.modality\) && \(/.test(edit));
  });
});
