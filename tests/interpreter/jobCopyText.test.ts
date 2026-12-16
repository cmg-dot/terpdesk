import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { jobCopyText } from "@/lib/jobCopyText";
import type { CopyableJob } from "@/lib/jobCopyText";
import { CopyJobDetailsButton } from "@/components/interpreter/CopyJobDetailsButton";

(globalThis as { React?: typeof React }).React = React;

/**
 * "Copy job details" on a booked job (owner, Paula's feedback 2026-12-17): the state's SRN and a clean organization first, then the
 * logistics (date, time, format, setting, the meeting, the place and its address on their own lines, the on-site contact) and the team.
 * Never the client's name, DOB, MRN, notes, a reference, the title (free text) or the passcode.
 */

// The page passes the whole job; the private fields ride along and must never come out.
const privateFields = {
  title: "Jordan Q. Client cardiology",
  clientName: "Jordan Q. Client",
  clientDob: "03/14/1961",
  mrn: "MRN-7731902",
  prepNotes: "Bring the cardiology packet",
  offerNotes: "Patient prefers ASL",
  passcode: "998877",
  data: { reference: "APT-4471" },
};
const PRIVATE = ["Jordan Q. Client", "cardiology", "03/14/1961", "MRN-7731902", "Patient prefers", "998877", "APT-4471"];

// Paula's job as it is stored: a virtual state job whose form put the host's city in Location and in both Address boxes.
const paula = {
  ...privateFields,
  srn: "202787458",
  billingOrganization: "WASILC",
  organization: "Rebecca Rodriguez",
  startsAt: "2026-12-16T18:45:00.000Z",
  endsAt: "2026-12-16T20:15:00.000Z",
  timeZone: "America/Los_Angeles",
  isVirtual: true,
  format: "Virtual",
  setting: "MEETING- 5 PEOPLE/MORE",
  platform: "Zoom",
  meetingLink: "https://dshs-telehealth.zoom.us/j/89527882574?pwd=abc",
  location: "Virtual",
  onsite: { venue: "Lacey", address: "Lacey Lacey, Washington", contact: "Rebecca Rodriguez" },
  team: { positions: 1, names: [] },
} as CopyableJob;

const inPersonTeam = {
  ...privateFields,
  srn: "202787459",
  organization: "Sound Mental Health",
  startsAt: "2027-01-15T17:00:00.000Z",
  endsAt: "2027-01-15T18:30:00.000Z",
  timeZone: "America/Los_Angeles",
  isVirtual: false,
  setting: "Medical",
  location: "Legacy Salmon Creek · Ocean 8 · 2211 NE 139th St",
  onsite: { venue: "Legacy Salmon Creek", room: "Ocean 8", address: "2211 NE 139th St, Vancouver, WA 98686", contact: "Front desk", contactMethod: "(206) 555-0100" },
  team: { positions: 2, names: ["Jordan Lee"] },
} as CopyableJob;

const hybrid = {
  ...privateFields,
  startsAt: "2027-01-15T17:00:00.000Z",
  endsAt: "2027-01-15T18:30:00.000Z",
  timeZone: "America/Los_Angeles",
  isVirtual: true,
  format: "Hybrid — in person and virtual", // what interpreterJobData.ts really sends
  setting: "Medical",
  platform: "Zoom",
  meetingLink: "https://zoom.us/j/123",
  meetingId: "123 456 789",
  location: "Virtual",
  onsite: { venue: "Harborview", address: "1200 Pine Street, Seattle" },
} as CopyableJob;

describe("jobCopyText", () => {
  it("Paula's virtual state job: SRN and organization first, and no made-up address", () => {
    assert.equal(
      jobCopyText(paula),
      [
        "SRN: 202787458",
        "Organization: WASILC",
        "Date: Wed, Dec 16, 2026",
        "Time: 10:45 AM - 12:15 PM PST",
        "Format: Virtual",
        "Setting: MEETING- 5 PEOPLE/MORE",
        "Platform: Zoom",
        "Meeting link: https://dshs-telehealth.zoom.us/j/89527882574?pwd=abc",
        "On-site contact: Rebecca Rodriguez",
      ].join("\n"),
    );
  });

  it("an in-person team job: the place and the address on their own lines, and the teammate", () => {
    assert.equal(
      jobCopyText(inPersonTeam),
      [
        "SRN: 202787459",
        "Organization: Sound Mental Health",
        "Date: Fri, Jan 15, 2027",
        "Time: 9:00 AM - 10:30 AM PST",
        "Format: In person",
        "Setting: Medical",
        "Place: Legacy Salmon Creek · Ocean 8",
        "Address: 2211 NE 139th St, Vancouver, WA 98686",
        "On-site contact: Front desk · (206) 555-0100",
        "Team: Jordan Lee",
      ].join("\n"),
    );
  });

  it("a hybrid job: the meeting, and the place because it has a real street", () => {
    const text = jobCopyText(hybrid);
    for (const line of ["Format: Hybrid, in person and virtual", "Platform: Zoom", "Meeting link: https://zoom.us/j/123", "Meeting ID: 123 456 789", "Place: Harborview", "Address: 1200 Pine Street, Seattle"]) {
      assert.ok(text.includes(line), line);
    }
  });
});

describe("the place and its address", () => {
  const where = (onsite: Record<string, string>, isVirtual = false) =>
    jobCopyText({ ...inPersonTeam, isVirtual, onsite, location: "", team: null }).split("\n").filter((l) => /^(Place|Address):/.test(l));

  it("a city typed into the street box is said once, and a place that only repeats it is dropped", () => {
    assert.deepEqual(where({ venue: "Lacey", address: "Lacey Lacey, Washington 98503" }), ["Address: Lacey, Washington 98503"]);
  });
  it("a real city with a doubled name is left alone", () => {
    assert.deepEqual(where({ venue: "Providence St. Mary", address: "401 W Poplar St, Walla Walla, WA 99362" }), ["Place: Providence St. Mary", "Address: 401 W Poplar St, Walla Walla, WA 99362"]);
  });
  it("a virtual job shows no place or address unless there is a real street", () => {
    assert.deepEqual(where({ venue: "Lacey", address: "Lacey, Washington 98503" }, true), []);
    assert.deepEqual(where({ venue: "Capitol Clinic", address: "1115 Washington St SE, Olympia" }, true), ["Place: Capitol Clinic", "Address: 1115 Washington St SE, Olympia"]);
  });
  it("an in-person job with only a place name still says where", () => {
    assert.deepEqual(where({ venue: "Capitol Clinic" }), ["Place: Capitol Clinic"]);
  });
});

describe("the team", () => {
  const team = (value: CopyableJob["team"]) => jobCopyText({ ...inPersonTeam, team: value }).split("\n").find((l) => l.startsWith("Team:")) ?? null;

  it("names the other booked interpreters", () => {
    assert.equal(team({ positions: 3, names: ["Jordan Lee", "Sam Ortiz"] }), "Team: Jordan Lee, Sam Ortiz");
  });
  it("says how many are still to be confirmed", () => {
    assert.equal(team({ positions: 2, names: [] }), "Team: 2 interpreters, teammate to be confirmed");
    assert.equal(team({ positions: 3, names: [] }), "Team: 3 interpreters, teammates to be confirmed");
    assert.equal(team({ positions: 3, names: ["Jordan Lee"] }), "Team: Jordan Lee, 1 more to be confirmed");
  });
  it("no line on a solo job, or before the team is known", () => {
    assert.equal(team({ positions: 1, names: [] }), null);
    assert.equal(team(null), null);
    assert.equal(team(undefined), null);
  });
});

describe("SRN and organization", () => {
  const lines = (over: Partial<CopyableJob>) => jobCopyText({ ...inPersonTeam, ...over }).split("\n");

  it("no SRN line on a job without one", () => {
    assert.ok(!lines({ srn: null }).some((l) => l.startsWith("SRN")));
  });
  it("the state's billing organization wins; otherwise the requester's organization only when it is clearly an organization", () => {
    assert.equal(lines({ billingOrganization: "DVR", organization: "Seattle Children's Hospital" })[1], "Organization: DVR");
    assert.equal(lines({ billingOrganization: null, organization: "Seattle Children's Hospital" })[1], "Organization: Seattle Children's Hospital");
    for (const organization of ["Jane Doe", "jane@clinic.org", "Call 360-555-0100", "WA ODHH", ""]) {
      assert.ok(!lines({ billingOrganization: null, organization }).some((l) => l.startsWith("Organization")), organization);
    }
  });
});

describe("what never leaves", () => {
  it("never the client, DOB, MRN, notes, references, the title or the passcode; no em dash", () => {
    for (const job of [paula, inPersonTeam, hybrid]) {
      const text = jobCopyText(job);
      for (const secret of PRIVATE) assert.ok(!text.includes(secret), secret);
      assert.ok(!text.includes(String.fromCharCode(0x2014)), "no em dash");
    }
  });
  it("no start: the date to be confirmed, and no time line", () => {
    const text = jobCopyText({ ...inPersonTeam, startsAt: null, endsAt: null });
    assert.ok(text.includes("\nDate: Date to be confirmed\n"));
    assert.ok(!text.includes("Time:"));
  });
});

describe("CopyJobDetailsButton", () => {
  it("says what it does and has a polite status for the result", () => {
    const html = renderToStaticMarkup(React.createElement(CopyJobDetailsButton, { text: "Date: x" }));
    assert.match(html, /<button[^>]*type="button"[^>]*>[\s\S]*Copy job details/);
    assert.match(html, /role="status"[^>]*aria-live="polite"|aria-live="polite"[^>]*role="status"/);
    assert.match(html, /min-h-\[44px\]/);
  });
});
