import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { jobCopyText } from "@/lib/jobCopyText";
import type { CopyableJob } from "@/lib/jobCopyText";
import { CopyJobDetailsButton } from "@/components/interpreter/CopyJobDetailsButton";

(globalThis as { React?: typeof React }).React = React;

/**
 * "Copy job details" on a booked job (owner): the logistics only. Date, time, format, setting, the address or the meeting link and
 * ID, and the on-site contact. Never the client's name, notes, a reference, the title (free text) or the passcode.
 */

// The page passes the whole job; the private fields ride along and must never come out.
const privateFields = {
  title: "Jordan Q. Client cardiology",
  clientName: "Jordan Q. Client",
  prepNotes: "Bring the cardiology packet",
  offerNotes: "Patient prefers ASL",
  passcode: "998877",
  data: { intake: { odhhSrn: "SRN-55501" }, reference: "APT-4471" },
};
const PRIVATE = ["Jordan Q. Client", "cardiology", "Patient prefers", "998877", "SRN-55501", "APT-4471"];

const inPerson = {
  ...privateFields,
  startsAt: "2027-01-15T17:00:00.000Z",
  endsAt: "2027-01-15T18:30:00.000Z",
  timeZone: "America/Los_Angeles",
  isVirtual: false,
  setting: "Medical",
  location: "1200 Pine Street",
  onsite: { venue: "Harborview Pavilion", room: "Suite 3", address: "1200 Pine Street, Seattle", contact: "Front desk", contactMethod: "(206) 555-0100" },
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
  onsite: { address: "1200 Pine Street, Seattle" },
} as CopyableJob;

describe("jobCopyText", () => {
  it("an in-person job: the logistics, in order", () => {
    assert.equal(
      jobCopyText(inPerson),
      [
        "Date: Fri, Jan 15, 2027",
        "Time: 9:00 AM - 10:30 AM PST",
        "Format: In person",
        "Setting: Medical",
        "Address: Harborview Pavilion · Suite 3, 1200 Pine Street, Seattle",
        "On-site contact: Front desk · (206) 555-0100",
      ].join("\n"),
    );
  });
  it("a hybrid job: the meeting and the address", () => {
    const text = jobCopyText(hybrid);
    for (const line of ["Format: Hybrid, in person and virtual", "Platform: Zoom", "Meeting link: https://zoom.us/j/123", "Meeting ID: 123 456 789", "Address: 1200 Pine Street, Seattle"]) {
      assert.ok(text.includes(line), line);
    }
  });
  it("never the client, notes, references, the title or the passcode; no em dash", () => {
    for (const job of [inPerson, hybrid]) {
      const text = jobCopyText(job);
      for (const secret of PRIVATE) assert.ok(!text.includes(secret), secret);
      assert.ok(!text.includes(String.fromCharCode(0x2014)), "no em dash");
    }
  });
  it("no start: the date to be confirmed, and no time line", () => {
    const text = jobCopyText({ ...inPerson, startsAt: null, endsAt: null });
    assert.ok(text.startsWith("Date: Date to be confirmed\n"));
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
