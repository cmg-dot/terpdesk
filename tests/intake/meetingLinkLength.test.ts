import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildDraftData } from "@/lib/odhhDraft";
import { parseIntakeEmail } from "@/lib/odhhEmailParser";
import { parseFormExtras } from "@/lib/odhhFormFields";

/**
 * Production audit, 2026-12-15: Microsoft Teams join links (480 to 700 characters, with their `context=` part) were saved cut at 300
 * characters, the cap for short form fields. A link must reach the meeting fields whole, while short text fields keep their 300 cap.
 */

const TEAMS =
  "https://teams.microsoft.com/l/meetup-join/19%3ameeting_NjQ5ZTFhYzQtYjE0Ny00ZDM1LWJmNTktMmQ4ZTc0OGQ5YzA2%40thread.v2/0" +
  "?context=%7b%22Tid%22%3a%2211d0e217-264e-400a-8ba0-57dcc127d72d%22%2c%22Oid%22%3a%226a0b7c33-1d2e-4f5a-9b8c-7d6e5f4a3b2c%22%7d" +
  "&anon=true&deeplinkId=8f3c2a1e-5b7d-4e9f-a1c3-2d4e6f8a0b1c&launchAgent=join_launcher&type=meetup-join&directDl=true&msLaunch=true" +
  "&enableMobilePage=true&suppressPrompt=true&correlationId=4b2d9e7f-1a3c-4e5f-8b6d-0c2e4a6f8b1d&messageId=0&language=en-US" +
  "&webjoin=true&isMeetingLinkSecured=true&tenantId=11d0e217-264e-400a-8ba0-57dcc127d72d&organizerId=6a0b7c33-1d2e-4f5a-9b8c-7d6e5f4a3b2c" +
  "&threadId=19%3ameeting_NjQ5ZTFhYzQtYjE0Ny00ZDM1LWJmNTktMmQ4ZTc0OGQ5YzA2%40thread.v2";

const form = (location: string[]): string =>
  [
    "Service Request #202788900",
    "3. APPOINTMENT INFORMATION",
    "Appointment Date: 12/18/2026",
    "Appointment Start Time: 10:00 AM",
    "Appointment End Time: 11:00 AM",
    "4. APPOINTMENT LOCATION",
    ...location,
    "5. CLIENT/EMPLOYEE INFORMATION",
    "Gender:",
  ].join("\n");

const draftOf = (raw: string) => {
  const parsed = parseIntakeEmail(raw, "Interpreter Request - 12/18/2026 - #202788900");
  const data = buildDraftData({ parsed, extras: parseFormExtras(raw), srn: parsed.srn, fromEmail: "x@example.invalid", subject: "s", rawContent: raw, contentHash: "h", receivedAt: "2026-12-15T00:00:00.000Z", warnings: [], startsAt: new Date("2026-12-18T18:00:00Z"), endsAt: new Date("2026-12-18T19:00:00Z") });
  return { parsed, details: data.details as Record<string, string>, onsite: data.onsite as Record<string, string> };
};

describe("a long meeting link is kept whole (production audit, 2026-12-15)", () => {
  it("the test link is a realistic long Teams join link", () => {
    assert.ok(TEAMS.length >= 650 && TEAMS.length <= 760, `length ${TEAMS.length}`);
  });

  for (const [name, lines] of [
    ["on the Virtual Meeting/Platform line", ["Location: Virtual", `Virtual Meeting/Platform: Microsoft Teams ${TEAMS}`]],
    ["on the line under the Virtual Meeting/Platform label", ["Location: Virtual", "Virtual Meeting/Platform: Microsoft Teams meeting Join:", TEAMS]],
    ["on the Address line, with the city below", ["Location: Virtual", `Address: ${TEAMS}`, "Vancouver, Washington 98682", "Virtual Meeting/Platform:"]],
    ["on the Location line", [`Location: ${TEAMS}`, "Virtual Meeting/Platform:"]],
  ] as const) {
    it(`${name}: details.meetingLink and virtualLink hold the full link`, () => {
      const { parsed, details } = draftOf(form([...lines]));
      assert.equal(parsed.meetingLink, TEAMS);
      assert.equal(details.meetingLink, TEAMS);
      assert.equal(details.virtualLink, TEAMS);
      assert.equal(details.formatCode, "virtual");
    });
  }

  it("the city after a link on the Address line is still the address, not the link", () => {
    const { onsite } = draftOf(form(["Location: Virtual", `Address: ${TEAMS}`, "Vancouver, Washington 98682", "Virtual Meeting/Platform:"]));
    assert.equal(onsite.address, "Vancouver, Washington 98682");
  });
});

describe("short text fields keep their 300-character cap", () => {
  const long = (word: string) => Array.from({ length: 80 }, () => word).join(" ");
  it("an address or a place name without a link is cut at 300", () => {
    const { onsite } = draftOf(form([`Location: ${long("Clinic")}`, `Address: ${long("Street")}`, "Virtual Meeting/Platform:"]));
    assert.ok(onsite.address.length <= 300, `address ${onsite.address.length}`);
    assert.ok(onsite.venue.length <= 300, `venue ${onsite.venue.length}`);
  });
  it("the purpose and the platform name are cut at 300", () => {
    const raw = form(["Location: Virtual", `Virtual Meeting/Platform: ${long("Teams")} ${TEAMS}`]).replace("4. APPOINTMENT LOCATION", `Purpose: ${long("Purpose")}\n4. APPOINTMENT LOCATION`);
    const { parsed, details } = draftOf(raw);
    assert.equal(parsed.purpose?.length, 300);
    assert.ok((details.platform ?? "").length <= 300);
    assert.equal(details.meetingLink, TEAMS);
  });
});
