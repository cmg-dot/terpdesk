import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { billingOrganizationName } from "@/lib/emailOrganization";
import { buildConfirmationEmail, buildOfferEmail } from "@/lib/jobEmails";
import { buildJobReminderEmail } from "@/lib/jobReminderEmail";
import { summarizeJob } from "@/lib/jobSummary";

/**
 * Josie (2026-12-14): state requests come from many organizations and regional branches (Seattle Children's, Sound Mental Health, DSB, DOL,
 * DOL-Lakewood, Olympic College, ...), and Program in the offer and booking confirmation emails should show the form's Billing Organization
 * Name as written, not only a short list of codes. A contact's name in that field is still never emailed, and the reminder stays WA ODHH.
 */

const job = (billOrg: unknown, program = "WA ODHH") =>
  summarizeJob({
    id: "5a8c56a4-0000-4000-8000-000000000002",
    title: "ODHH SRN #202787461",
    createdAt: new Date("2026-11-24T17:00:00Z"),
    data: {
      intake: { program, odhhSrn: "202787461" },
      details: { setting: "Medical", format: "Virtual", timeZone: "America/Los_Angeles", deafParticipant: "Test Client Person" },
      requester: { org: "WA ODHH", billOrg },
      schedule: { startsAt: "2026-11-24T17:00:00.000Z", endsAt: "2026-11-24T19:00:00.000Z" },
    },
  });

describe("billingOrganizationName: the form's name, as written", () => {
  it("Josie's organizations and branches pass through exactly", () => {
    for (const name of ["Seattle Children's", "Sound Mental Health", "DSB", "DOL", "DOL-Lakewood", "DOL-Vancouver", "DOL-Tacoma", "Olympic College", "DVR", "WASILC", "SCC", "WSH", "L&I"]) {
      assert.equal(billingOrganizationName(name), name, name);
    }
    assert.equal(billingOrganizationName("University of Washington - DECOD"), "University of Washington - DECOD");
    assert.equal(billingOrganizationName("Kaiser Permanente"), "Kaiser Permanente");
  });
  it("the state form's '- CODE - Description' shape reads its code, with any dash", () => {
    assert.equal(billingOrganizationName("- DVR - DVR Access for Employees"), "DVR");
    assert.equal(billingOrganizationName("- DOL-Lakewood - Department of Licensing"), "DOL-Lakewood");
    assert.equal(billingOrganizationName("— DVR — DVR Access for Employees"), "DVR");
    assert.equal(billingOrganizationName("– DSB – Department of Services for the Blind"), "DSB");
  });
  it("a curly apostrophe and extra spacing are tidied", () => {
    assert.equal(billingOrganizationName("  Seattle   Children’s "), "Seattle Children's");
  });
  it("a contact's name is stripped, wherever it sits", () => {
    const cases: [string, string][] = [
      ["Renee Takeuchi - DVR", "DVR"],
      ["DVR - Renee Takeuchi", "DVR"],
      ["RENEE TAKEUCHI - DVR", "DVR"],
      ["Renee Takeuchi (DVR)", "DVR"],
      ["Renee Takeuchi, WSH", "WSH"],
      ["Renee Takeuchi - Sound Mental Health", "Sound Mental Health"],
      ["Seattle Children's - Jane Doe", "Seattle Children's"],
      ["Seattle Children's - 206-555-0100", "Seattle Children's"],
      ["Olympic College, billing@olympic.example.edu", "Olympic College"],
    ];
    for (const [value, expected] of cases) assert.equal(billingOrganizationName(value), expected, value);
  });
  it("nothing when only a person, a number, an address, a link or a placeholder is left", () => {
    for (const unsafe of [
      "Renee Takeuchi", "RENEE TAKEUCHI", "Pat Lee SCC", "Renee Takeuchi DVR", "206-555-0100", "billing@dshs.wa.gov", "www.example.org",
      "Seattle Children's 2065550100", "WA ODHH", "", "   ", undefined, null, 42, `Seattle Children's ${"Hospital ".repeat(12)}`,
    ]) {
      assert.equal(billingOrganizationName(unsafe), null, String(unsafe));
    }
  });
});

describe("Program in the emails (offer and booking confirmation; never the reminder)", () => {
  it("the offer and confirmation show the name; a non-state job and no name keep the fixed label", () => {
    const s = job("Sound Mental Health");
    assert.equal(s.billingOrganization, "Sound Mental Health");
    assert.ok(buildOfferEmail(s, "https://x.test/a", "https://x.test/d", null).text.includes("Program: Sound Mental Health"));
    assert.ok(buildConfirmationEmail(s, "Paula", "https://x.test/details").text.includes("Program: Sound Mental Health"));
    assert.equal(job("Sound Mental Health", "Agency (general)").billingOrganization, null);
    assert.ok(buildConfirmationEmail(job("Renee Takeuchi"), "Paula", null).text.includes("Program: WA ODHH"));
  });
  it("the offer hides an Organization row that names the same organization as Program", () => {
    const rowLabels = (text: string) => text.split("\n\n")[1].split("\n").map((l) => l.split(":")[0]);
    for (const [billOrg, organization] of [
      ["Seattle Children's", "Seattle Children's"],
      ["Seattle Children's", "seattle children’s"],
      ["- DOL-Lakewood - Department of Licensing", "DOL-Lakewood"],
    ]) {
      const email = buildOfferEmail(job(billOrg), "https://x.test/a", "https://x.test/d", null, organization);
      assert.ok(!rowLabels(email.text).includes("Organization"), `${billOrg} / ${organization}`);
    }
    const different = buildOfferEmail(job("DVR"), "https://x.test/a", "https://x.test/d", null, "Seattle Children's Hospital");
    assert.ok(rowLabels(different.text).includes("Organization"));
  });
  it("the name is escaped in the HTML", () => {
    const email = buildConfirmationEmail(job("Smith & Jones Clinic"), "Paula", null);
    assert.ok(email.text.includes("Program: Smith & Jones Clinic"));
    assert.ok(email.html.includes("Smith &amp; Jones Clinic"), "escaped");
  });
  it("the 24-hour reminder stays WA ODHH and never names the organization", () => {
    const email = buildJobReminderEmail({ summary: job("Sound Mental Health"), name: "Paula", jobUrl: "https://x.test/job" });
    assert.ok(email.text.includes("Program: WA ODHH"));
    assert.ok(!`${email.subject}${email.html}${email.text}`.includes("Sound Mental Health"));
  });
});
