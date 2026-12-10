import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { summarizeJob } from "@/lib/jobSummary";

/** The 24-hour reminder email: the restricted summary and a link to the job, never the place, the client, notes or a reference. */

const PRIVATE = ["1200 Pine Street", "Harborview Pavilion", "Jordan Q. Client", "Bring the cardiology packet", "APT-4471"];
const request = {
  id: "req-1",
  title: "Cardiology follow-up",
  createdAt: new Date("2026-11-30T00:00:00Z"),
  data: {
    startsAt: "2026-12-12T17:00:00.000Z",
    endsAt: "2026-12-12T18:30:00.000Z",
    reference: "APT-4471",
    details: { format: "In person", setting: "Medical", timeZone: "America/Los_Angeles", deafParticipant: "Jordan Q. Client" },
    onsite: { venue: "Harborview Pavilion", address: "1200 Pine Street" },
    location: "1200 Pine Street",
    prepNotes: "Bring the cardiology packet",
  },
};
const summary = summarizeJob(request as never);
if (summary.reference) PRIVATE.push(summary.reference);
const build = async (over: Record<string, unknown> = {}) =>
  (await import("@/lib/jobReminderEmail")).buildJobReminderEmail({ summary, name: "Sam", jobUrl: "https://app.example/jobs/offer-a", ...over } as never);
const FOOTER = "For your clients' privacy, location and preparation details are never sent by email. Please don't forward this message.";

describe("buildJobReminderEmail", () => {
  it("subject names the job by its date", async () => {
    assert.equal((await build()).subject, `Job reminder · ${summary.shortDate} - terpDESK`);
  });
  it("the date, time and the button to the job", async () => {
    const { html, text } = await build();
    for (const body of [html, text]) {
      assert.ok(body.includes(summary.dateLabel) && body.includes(summary.timeLabel), "date and time");
      assert.ok(body.includes("Open this job in terpDESK") && body.includes("https://app.example/jobs/offer-a"), "the button");
    }
    assert.match(html, /<a[^>]*href="https:\/\/app\.example\/jobs\/offer-a"/);
  });
  it("the privacy footer, and nothing private", async () => {
    const { html, text, subject } = await build();
    for (const body of [html, text]) assert.ok(body.includes(FOOTER) || body.includes(FOOTER.replace("'", "&#39;")) || body.includes(FOOTER.replace("'", "&#x27;")), "footer");
    for (const secret of PRIVATE) for (const body of [html, text, subject]) assert.ok(!body.includes(secret), secret);
    for (const body of [html, text, subject]) assert.ok(!body.includes(String.fromCharCode(0x2014)), "no em dash");
  });
  it("no link: no button, sign in instead", async () => {
    const { html, text } = await build({ jobUrl: null });
    for (const body of [html, text]) {
      assert.ok(!body.includes("Open this job in terpDESK"));
      assert.ok(body.includes("Sign in to terpDESK to see the location, appointment notes and prep materials."));
    }
  });
  it("greets by name when known", async () => {
    assert.ok((await build()).text.startsWith("Your job is coming up, Sam."));
    const nameless = await build({ name: "" });
    assert.ok(nameless.text.startsWith("Your job is coming up.") && !nameless.html.includes(", </h1>"));
  });
});
