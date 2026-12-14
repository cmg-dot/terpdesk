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
    // Review fix: only KNOWN codes count, so an unknown one ("DECOD") is left out.
    assert.equal(billingOrganizationName("University of Washington - DECOD"), "University of Washington");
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

describe("review fixes: no person's name, ID or address through any other shape", () => {
  it("a known agency at the start of a piece shows the agency only, whatever follows it", () => {
    for (const value of [
      "DVR/Renee Takeuchi", "DVR: Renee Takeuchi", "DVR; Renee Takeuchi", "DVR & Renee Takeuchi", "DVR and Renee Takeuchi", "DVR attn Renee Takeuchi",
      "DVR c/o Renee Takeuchi", "DVR Counselor Renee Takeuchi", "DVR John Smith", "DVR | Renee Takeuchi", "DVR [Renee Takeuchi]",
      "DVR\nRenee Takeuchi", "DVR\tRenee Takeuchi", "DVR ‐ Renee Takeuchi", "DVR − Renee Takeuchi", "DVR-Renee Takeuchi", "DVR SRN 202", "DVR Client ID 123",
    ]) {
      assert.equal(billingOrganizationName(value), "DVR", JSON.stringify(value));
    }
    assert.equal(billingOrganizationName("DSHS Renee Takeuchi"), "DSHS");
  });
  it("only known agency codes count as codes, so an upper-case name, a placeholder or a credential never shows", () => {
    for (const value of ["NGUYEN", "SMITH, JOHN", "SMITH-John Doe", "TBD", "NONE", "NA", "SELF", "PRIVATE", "UNKNOWN", "MD", "RN", "LMHC"]) {
      assert.equal(billingOrganizationName(value), null, value);
    }
    assert.equal(billingOrganizationName("TAKEUCHI, RENEE - DVR"), "DVR");
    assert.equal(billingOrganizationName("Jane Doe, MD - Sound Mental Health"), "Sound Mental Health");
  });
  it("a name beside an organization in the same piece, a visit or a title, never shows", () => {
    for (const value of [
      "Seattle Children's Jane Doe", "Sound Mental Health attn Jane Doe", "Jane Doe at Sound Mental Health", "Jane Doe c/o Valley Medical Center",
      "Dr. Jane Doe Clinic", "Clinic of Dr. Renee Takeuchi", "Medical appt for John Smith", "Clinic visit John Smith", "Jane Doe (Seattle Children's Hospital patient)",
    ]) {
      assert.equal(billingOrganizationName(value), null, value);
    }
  });
  it("no digits in a name, so an address, room or ID number never shows", () => {
    for (const value of ["Office at 12 Main St", "County Court Room 5B", "Valley Clinic 12"]) assert.equal(billingOrganizationName(value), null, value);
  });
  it("no stray dash after a bracket, and 'Childrens' without an apostrophe is still an organization", () => {
    assert.equal(billingOrganizationName("John Smith (student) - Tacoma School District"), "Tacoma School District");
    assert.equal(billingOrganizationName("Seattle Children's (Main Campus) - Valley Clinic"), "Seattle Children's - Valley Clinic");
    assert.equal(billingOrganizationName("Seattle Childrens"), "Seattle Childrens");
  });
  it("names written 'X of Y' and the plausible others still show", () => {
    for (const name of ["Department of Licensing", "University of Washington", "Valley Medical Center", "Tacoma Community College", "Harborview Medical Center", "Smith & Jones Clinic"]) {
      assert.equal(billingOrganizationName(name), name, name);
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
