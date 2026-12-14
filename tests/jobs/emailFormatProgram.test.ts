import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { billingOrganizationName, sanitizeOrganization } from "@/lib/emailOrganization";
import { buildConfirmationEmail, buildInterpreterNoticeEmail, buildOfferEmail } from "@/lib/jobEmails";
import { EMAIL_FORMAT_LABELS, resolveJobFormat } from "@/lib/jobFormat";
import { buildJobReminderEmail } from "@/lib/jobReminderEmail";
import { summarizeJob } from "@/lib/jobSummary";
import { mapRequestRow } from "@/lib/mapRequestRow";

/**
 * Josie's feedback (2026-12-14): a virtual job's email said "Format: In person", and Program should name the billing organization (DVR,
 * WASILC, SCC, WSH). One format rule for emails and the app; the billing organization in the offer and booking confirmation emails only,
 * on state jobs only, never the place, client or SRN.
 */

const ADDRESS = "4800 Sand Point Way NE, Seattle, WA 98105";
const LINK = "https://zoom.us/j/98765432100";
const request = (data: Record<string, unknown>, title = "ODHH SRN #202787460") => ({
  id: "5a8c56a4-0000-4000-8000-000000000001",
  title,
  createdAt: new Date("2026-11-24T17:00:00Z"),
  status: "Open",
  data: {
    intake: { program: "WA ODHH", odhhSrn: "202787460" },
    details: { setting: "Medical Provider-Medicaid", deafParticipant: "Test Client Person", timeZone: "America/Los_Angeles" },
    onsite: {},
    schedule: { startsAt: "2026-11-24T17:00:00.000Z", endsAt: "2026-11-24T19:00:00.000Z" },
    ...data,
  },
});
const withDetails = (details: Record<string, unknown>, onsite: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  request({ details: { setting: "Medical", timeZone: "America/Los_Angeles", deafParticipant: "Test Client Person", ...details }, onsite, ...extra });
const kindOf = (r: ReturnType<typeof request>) => resolveJobFormat(r.data).kind;

describe("the one format rule", () => {
  it("a saved format counts, and a meeting link makes a job online whatever it says", () => {
    assert.equal(kindOf(withDetails({ format: "Virtual" })), "virtual");
    assert.equal(kindOf(withDetails({ format: "In person" }, { venue: "Lakeshore Clinic" })), "in_person");
    assert.equal(kindOf(withDetails({ format: "In person", meetingLink: LINK })), "virtual");
    assert.equal(kindOf(withDetails({ format: "In person", meetingLink: LINK }, { venue: "Lakeshore Clinic", address: ADDRESS })), "hybrid");
    assert.equal(kindOf(withDetails({ format: "Hybrid — in person and virtual" }, { address: ADDRESS })), "hybrid");
    assert.equal(kindOf(withDetails({ format: "Hybrid" })), "hybrid");
  });
  it("with no saved format: the state form's code, the isVirtual flag, then the venue (a Virtual or empty venue is Virtual)", () => {
    assert.equal(kindOf(withDetails({ formatCode: "virtual" })), "virtual");
    assert.equal(kindOf(withDetails({}, {}, { isVirtual: true })), "virtual");
    assert.equal(kindOf(withDetails({}, { venue: "Virtual" })), "virtual");
    assert.equal(kindOf(withDetails({})), "virtual");
    assert.equal(kindOf(withDetails({}, { venue: "Lakeshore Clinic" })), "in_person");
    assert.equal(kindOf(withDetails({ virtualLink: LINK }, { venue: "Lakeshore Clinic", room: "4B" })), "hybrid");
    assert.equal(kindOf(request({ format: "Virtual", details: {} })), "virtual");
  });
  it("review fix: no format and no venue, but an address, building or room, is in person (auto-book stays virtual-only)", () => {
    assert.equal(kindOf(withDetails({}, { address: ADDRESS })), "in_person");
    assert.equal(kindOf(withDetails({}, { room: "4B" })), "in_person");
    assert.equal(summarizeJob(withDetails({}, { address: ADDRESS })).isVirtual, false);
  });
  it("emails use three fixed labels, with no em dash; the app keeps its own wording", () => {
    assert.deepEqual(EMAIL_FORMAT_LABELS, { in_person: "In person", virtual: "Virtual", hybrid: "Hybrid (in person and virtual)" });
    const hybrid = resolveJobFormat(withDetails({ format: "In person", meetingLink: LINK }, { address: ADDRESS }).data);
    assert.equal(hybrid.emailLabel, "Hybrid (in person and virtual)");
    assert.equal(hybrid.display, "Hybrid — in person and virtual");
    assert.equal(hybrid.isVirtual, true);
    for (const label of Object.values(EMAIL_FORMAT_LABELS)) assert.ok(!label.includes("—"), label);
  });
});

describe("Format in the emails (Josie's virtual job)", () => {
  const virtualSavedInPerson = withDetails({ format: "In person", meetingLink: LINK });
  it("summarizeJob says Virtual, and the offer and confirmation say so", () => {
    const s = summarizeJob(virtualSavedInPerson);
    assert.equal(s.format, "Virtual");
    assert.equal(s.isVirtual, true);
    assert.ok(buildOfferEmail(s, "https://x.test/a", "https://x.test/d", null).text.includes("Format: Virtual"));
    assert.ok(buildConfirmationEmail(s, "Paula", "https://x.test/details").text.includes("Format: Virtual"));
  });
  it("a job with no saved format and no venue is no longer In person", () => {
    assert.equal(summarizeJob(withDetails({})).format, "Virtual");
  });
});

describe("the staff edit form starts from the same rule (no In person written back onto an online job)", () => {
  it("the request the edit page loads carries the resolved format", () => {
    const mapped = mapRequestRow(withDetails({ meetingLink: LINK }, { venue: "Lakeshore Clinic" }), []);
    assert.equal(mapped.details.format, "Virtual");
    assert.equal(mapped.isVirtual, true);
  });
  it("review fix: a format staff already saved is kept, so a save that changes nothing changes nothing", () => {
    const mapped = mapRequestRow(withDetails({ format: "In person", meetingLink: LINK }, { venue: "Lakeshore Clinic", address: ADDRESS }), []);
    assert.equal(mapped.details.format, "In person");
    assert.equal(mapped.isVirtual, true);
  });
  it("neither the edit page nor updateRequest falls back to In person", () => {
    const edit = readFileSync(join(process.cwd(), "src/app/(dashboard)/requests/[id]/edit/page.tsx"), "utf8");
    assert.ok(!/modality: existingRequest\?\.details\?\.format \|\| "In person"/.test(edit));
    const action = readFileSync(join(process.cwd(), "src/app/actions/updateRequest.ts"), "utf8");
    assert.ok(!/const newFormat = [^\n]*\|\| "In person"/.test(action));
  });
});

describe("the billing organization", () => {
  const billed = (billOrg: unknown, program = "WA ODHH") => summarizeJob(request({ intake: { program, odhhSrn: "202787460" }, requester: { org: "WA ODHH", billOrg } }));
  it("its code, as the state form writes it", () => {
    assert.equal(billingOrganizationName("- DVR - DVR Access for Employees"), "DVR");
    assert.equal(billingOrganizationName("  SCC "), "SCC");
    assert.equal(billingOrganizationName("University of Washington - DECOD"), "University of Washington - DECOD");
  });
  it("a state job names DVR, WASILC, SCC or WSH", () => {
    for (const code of ["DVR", "WASILC", "SCC", "WSH"]) assert.equal(billed(code).billingOrganization, code, code);
    assert.equal(billed("- DVR - DVR Access for Employees").billingOrganization, "DVR");
  });
  it("a contact's name is stripped and never reaches Program; an organization's own name now does (Josie, 2026-12-14: tests/jobs/programBillingOrg.test.ts)", () => {
    for (const [value, expected] of [["Renee Takeuchi - DVR", "DVR"], ["Renee Takeuchi (DVR)", "DVR"], ["Renee Takeuchi, WSH", "WSH"], ["Seattle Children's Hospital", "Seattle Children's Hospital"]]) {
      assert.equal(billed(value).billingOrganization, expected, value);
    }
    assert.equal(billed("Pat Lee SCC").billingOrganization, null);
  });
  it("review fix: SCC and WSH do not widen the offer's Organization filter", () => {
    for (const unsafe of ["Pat Lee SCC", "Renee Takeuchi, WSH"]) assert.equal(sanitizeOrganization(unsafe), null, unsafe);
  });
  it("nothing for a person's name, a number, an empty value or a non-state job", () => {
    for (const unsafe of ["Renee Takeuchi", "206-555-0100", "billing@dshs.wa.gov", "", undefined, "WA ODHH"]) assert.equal(billed(unsafe).billingOrganization, null, String(unsafe));
    assert.equal(billed("DVR", "Agency (general)").billingOrganization, null);
  });
  it("the funding program itself is unchanged (billing categories read it)", () => {
    assert.equal(billed("WSH").program, "WA ODHH");
  });
});

describe("Program in each email: offer and booking confirmation only", () => {
  const job = (billOrg?: string) => summarizeJob(withDetails({ format: "Virtual" }, {}, { requester: { org: "WA ODHH", ...(billOrg ? { billOrg } : {}) } }));
  const offer = (billOrg?: string, organization?: string | null) => buildOfferEmail(job(billOrg), "https://x.test/a", "https://x.test/d", null, organization);
  const rowLabels = (text: string) => text.split("\n\n")[1].split("\n").map((l) => l.split(":")[0]);

  it("the offer names it, and hides an Organization row that says the same", () => {
    const email = offer("- DVR - DVR Access for Employees", "- DVR - DVR Access for Employees");
    assert.ok(email.text.includes("Program: DVR"));
    assert.deepEqual(rowLabels(email.text), ["Assignment", "Date", "Time", "Format", "Setting", "Role", "Program"]);
    assert.ok(!email.html.includes("Organization"));
  });
  it("a different organization keeps its own row", () => {
    const email = offer("DVR", "Seattle Children's Hospital");
    assert.deepEqual(rowLabels(email.text), ["Assignment", "Organization", "Date", "Time", "Format", "Setting", "Role", "Program"]);
    assert.ok(email.text.includes("Program: DVR"));
  });
  it("no billing organization: Program stays WA ODHH", () => {
    assert.ok(offer().text.includes("Program: WA ODHH"));
    assert.ok(buildConfirmationEmail(job(), "Paula", null).text.includes("Program: WA ODHH"));
  });
  it("the booking confirmation names it", () => {
    const email = buildConfirmationEmail(job("WSH"), "Paula", "https://x.test/details");
    assert.ok(email.text.includes("Program: WSH"));
    assert.ok(email.html.includes("WSH"));
  });
  it("the reminder and the notices never do", () => {
    const s = job("WSH");
    const reminder = buildJobReminderEmail({ summary: s, name: "Paula", jobUrl: "https://x.test/job" });
    const notice = buildInterpreterNoticeEmail({ title: "Booking cancelled", line: "This job was cancelled.", action: "Nothing to do.", summary: s, buttons: [] });
    for (const email of [reminder, notice]) {
      assert.ok(email.text.includes("Program: WA ODHH"));
      assert.ok(!`${email.subject}${email.html}${email.text}`.includes("WSH"));
    }
  });
  it("still no place, client, SRN or meeting link in either email", () => {
    const s = summarizeJob(withDetails({ format: "In person", meetingLink: LINK }, { venue: "Lakeshore Clinic", address: ADDRESS, room: "Ocean 8" }, { requester: { billOrg: "WSH" } }));
    for (const email of [buildOfferEmail(s, "https://x.test/a", "https://x.test/d", null, "WSH"), buildConfirmationEmail(s, "Paula", "https://x.test/details")]) {
      const all = `${email.subject}${email.html}${email.text}`;
      for (const never of [ADDRESS, "Lakeshore Clinic", "Ocean 8", "Test Client Person", "202787460", LINK]) assert.ok(!all.includes(never), never);
      assert.ok(all.includes("Hybrid (in person and virtual)"));
    }
  });
});
