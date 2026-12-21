import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state } from "../availability/harness";

/**
 * 2026-12-22 audit: the state's form for #202788223 (an appointment on 1/18/2027) came with the placeholder times "1:00 AM" to
 * "1:00 AM". The parser rightly made no job, but the Inbox said "No action" and nobody was told. A real state form whose times cannot be
 * read is now "Needs a look", with one alert per request number. Names, numbers and addresses below are made up.
 */

let ingestInboxStateForm: typeof import("@/lib/inboxFormIngest").ingestInboxStateForm;
let outcomeView: typeof import("@/lib/inboxOutcome").outcomeView;
before(async () => {
  await install();
  ({ ingestInboxStateForm } = await import("@/lib/inboxFormIngest"));
  ({ outcomeView } = await import("@/lib/inboxOutcome"));
});
beforeEach(reset);

const SRN = "202788223";
const form = (start: string, end: string) =>
  [
    `Subject: Interpreter Request - 1/18/2027 - #${SRN}`,
    `https://fortress.wa.gov/dshs/odhhapps/Interpreter/servicerequest.aspx?id=${SRN}`,
    "1. INTERPRETER AGENCY",
    `Service Request #${SRN}`,
    "Requestor Name: Pat Test",
    "Requestor Email: pat.test@dshs.wa.gov",
    "2. ACCOUNT INFORMATION",
    "Billing Organization Name: Test Division",
    "3. APPOINTMENT INFORMATION",
    "Appointment Date: 1/18/2027",
    `Appointment Start Time: ${start}`,
    `Appointment End Time: ${end}`,
    "4. APPOINTMENT LOCATION",
    "Location: Office of Testing",
    "Address: 1115 Washington St SE, Olympia, WA 98504",
  ].join("\n");

const mail = (body: string) => ({ senderEmail: "odhh@dshs.wa.gov", subject: `Interpreter Request - 1/18/2027 - #${SRN}`, bodyText: body, authenticated: true, messageId: "<m-1@example.invalid>", receivedAt: new Date("2026-12-03T22:13:00Z") });
const inboxMarks = () => state.updated.filter((u) => u.table === "agency_inbox").map((u) => u.set as { outcome: string; kind: string; srn: string | null });
const alerts = () => state.inserted.filter((i) => i.table === "notifications").flatMap((i) => (Array.isArray(i.values) ? i.values : [i.values]) as { title: string; message: string; href: string }[]);

describe("a state form whose times cannot be read", () => {
  it("is 'Needs a look' in the Inbox (not 'No action'), makes no job, and alerts staff with the request number only", async () => {
    state.rows.users = [{ id: "staff-1" }];
    const result = await ingestInboxStateForm(mail(form("1:00 AM", "1:00 AM")));
    assert.equal(result, "form_unreadable");
    assert.deepEqual(inboxMarks().map((m) => [m.kind, m.outcome, m.srn]), [["state_request_form", "form_unreadable", SRN]]);
    assert.equal(state.inserted.filter((i) => i.table === "requests").length, 0, "no job is guessed");
    assert.deepEqual(outcomeView("form_unreadable"), { label: "Needs a look", tone: "attention" });
    const [alert] = alerts();
    assert.equal(alert.title, "State form needs a look");
    assert.equal(alert.message, `The state's request form for SRN #${SRN} arrived, but its appointment date and times could not be read, so no job was made. Open the Inbox to add it.`);
    assert.equal(alert.href, "/inbox");
  });

  it("alerts once per request number: a repeat of the same form adds no second alert", async () => {
    state.rows.users = [{ id: "staff-1" }];
    state.rows.notifications = [{ id: "n-1" }];
    assert.equal(await ingestInboxStateForm(mail(form("1:00 AM", "1:00 AM"))), "form_unreadable");
    assert.deepEqual(alerts(), []);
  });

  it("an email that is not the state's form stays quiet ('No action')", async () => {
    const result = await ingestInboxStateForm({ ...mail("Can you cover interpreter 12/3, 1pm?"), subject: "interpreter 12/3, 1pm?" });
    assert.equal(result, "skipped");
    assert.deepEqual(alerts(), []);
  });
});
