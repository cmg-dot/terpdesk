import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, reset, state, agency, interpreter } from "../availability/harness";

(globalThis as { React?: typeof React }).React = React;

/**
 * Josie's item 6 (2026-12-17): recording past jobs. Staff can book someone onto a job that has started or ended ("Record past booking"):
 * no offer, no emails, an audit row and an activity line. Staff can edit a past booked job; booked interpreters are not emailed about it.
 * Offers and Auto-book stay blocked on past jobs.
 */

const REQ = "7d1b5fac-174e-4017-81d9-da31d16f69ac";
const A = "11111111-1111-4111-8111-111111111111";
const past = { startsAt: "2026-12-10T17:00:00.000Z", endsAt: "2026-12-10T19:00:00.000Z" };
const future = { startsAt: "2027-01-15T17:00:00.000Z", endsAt: "2027-01-15T19:00:00.000Z" };
const confirmations: string[] = [];
const notices: { title: string }[] = [];
const sent: string[] = [];

let recordPastBooking: (input: unknown) => Promise<{ success: boolean; error?: string; email?: string; status?: string }>;
let autoBookInterpreter: (input: unknown) => Promise<{ success: boolean; error?: string }>;
let createOffer: (input: unknown) => Promise<{ success: boolean; error?: string }>;
let getRequestEditLock: (id: string, now?: Date) => Promise<{ locked: boolean; booked?: boolean; past?: boolean; message?: string }>;
let announceEdit: (after: unknown, notice: unknown, actor: string | null, message?: unknown, options?: { past?: boolean }) => Promise<{ notified: number }>;
let DirectAssignPanel: (props: Record<string, unknown>) => React.ReactElement;

before(async () => {
  await install();
  mock.module("@/lib/roster", { namedExports: { getRosterInterpreters: async () => [{ id: A, name: "Avery Brooks" }] } });
  mock.module("@/lib/rosterMember", { namedExports: { isRosterMember: async () => true } });
  mock.module("@/lib/agencyPermissions", { namedExports: { readPermission: async () => ({ allowsAutoBook: true }) } });
  mock.module("@/app/actions/interpreterFit", { namedExports: { checkInterpreterFit: async () => ({ fit: "available" }) } });
  mock.module("@/lib/jobEmails", {
    namedExports: {
      sendBookingConfirmation: async (p: { interpreterId: string }) => (confirmations.push(p.interpreterId), "sent"),
      interpreterEmailTitle: (prefix: string) => prefix,
    },
  });
  mock.module("@/lib/notifications", { namedExports: { notifyInterpreter: async (_id: string, n: { title: string }) => void notices.push(n), notifyAgencyAdmins: async () => undefined } });
  mock.module("@/lib/timesheetEmail", { namedExports: { sendEmail: async (to: string) => (sent.push(to), "sent") } });
  ({ recordPastBooking } = (await import("@/app/actions/recordPastBooking")) as never);
  ({ autoBookInterpreter } = (await import("@/app/actions/autoBookInterpreter")) as never);
  ({ createOffer } = (await import("@/app/actions/createOffer")) as never);
  ({ getRequestEditLock } = (await import("@/lib/offerLock")) as never);
  ({ announceEdit } = (await import("@/lib/jobUpdateNotice")) as never);
  ({ DirectAssignPanel } = (await import("@/components/requests/DirectAssignPanel")) as never);
});
beforeEach(() => {
  reset();
  confirmations.length = 0;
  notices.length = 0;
  sent.length = 0;
});

const job = (times: typeof past, extra: Record<string, unknown> = {}) => ({ id: REQ, title: "t", status: "Unfilled / draft", createdAt: new Date(times.startsAt), data: { ...times, ...extra } });
const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => i.values as { action: string; details: string });
const activity = () => state.inserted.filter((i) => i.table === "request_activity").map((i) => i.values as { kind: string; message: string; audience: string });

describe("Record past booking", () => {
  it("books someone onto a job that already happened, with no offer and no emails, and audits it", async () => {
    state.session = agency();
    state.rows = { requests: [job(past)], offers: [] };
    const result = await recordPastBooking({ jobId: REQ, interpreterId: A });
    assert.equal(result.success, true, result.error);
    assert.equal(result.email, "not_sent");
    assert.deepEqual(confirmations, [], "no booking confirmation");
    assert.deepEqual(sent, [], "no email of any kind");
    const audit = audits().find((a) => a.action === "past_job_backfilled");
    assert.ok(audit, "audit row");
    assert.equal(audit.details, `requestId=${REQ}; interpreterId=${A}; position=1; withdrawnOffers=0`);
    assert.ok(activity().some((a) => a.kind === "assigned" && a.message.startsWith("Recorded as worked (past job)")));
    assert.ok(state.inserted.some((i) => i.table === "offers" && (i.values as { status: string }).status === "accepted"));
  });

  it("is for past jobs only: a future job is refused (staff use Directly assign)", async () => {
    state.session = agency();
    state.rows = { requests: [job(future)], offers: [] };
    const result = await recordPastBooking({ jobId: REQ, interpreterId: A });
    assert.equal(result.success, false);
    assert.match(result.error ?? "", /hasn't started yet/);
    assert.ok(!state.inserted.some((i) => i.table === "offers"));
  });

  it("agency staff only, and only someone on the active roster", async () => {
    for (const session of [null, interpreter(A)]) {
      state.session = session;
      assert.equal((await recordPastBooking({ jobId: REQ, interpreterId: A })).success, false);
    }
    state.session = agency();
    state.rows = { requests: [job(past)], offers: [] };
    const result = await recordPastBooking({ jobId: REQ, interpreterId: "22222222-2222-4222-8222-222222222222" });
    assert.equal(result.success, false);
    assert.match(result.error ?? "", /active roster/);
  });
});

describe("offers and Auto-book stay blocked on past jobs", () => {
  it("Auto-book refuses a past job", async () => {
    state.session = agency();
    state.rows = { requests: [job(past, { details: { format: "Virtual", meetingLink: "https://zoom.us/j/1" } })], offers: [] };
    const result = await autoBookInterpreter({ jobId: REQ, interpreterId: A });
    assert.equal(result.success, false);
    assert.match(result.error ?? "", /already started or passed/);
    assert.deepEqual(confirmations, []);
  });
  it("a new offer on a past job is refused", async () => {
    state.session = agency();
    state.rows = { requests: [job(past)], offers: [] };
    const result = await createOffer({ requestId: REQ, interpreterId: A, expiresInMinutes: 60 });
    assert.equal(result.success, false);
    assert.match(result.error ?? "", /already started or passed/);
  });
});

describe("editing a past booked job", () => {
  it("the edit lock no longer blocks a booked job that has started; it says it is past", async () => {
    state.rows = { requests: [{ ...job(past), status: "booked" }], offers: [{ status: "accepted", expiresAt: new Date("2026-12-10T19:00:00Z") }] };
    assert.deepEqual(await getRequestEditLock(REQ, new Date("2026-12-17T00:00:00Z")), { locked: false, booked: true, past: true });
  });
  it("a waiting offer still locks it", async () => {
    state.rows = { requests: [job(future)], offers: [{ status: "pending", expiresAt: new Date("2027-01-10T00:00:00Z") }] };
    assert.equal((await getRequestEditLock(REQ, new Date("2026-12-17T00:00:00Z"))).locked, true);
  });
  it("a past edit is logged and audited (counts only) and emails or notifies nobody", async () => {
    state.rows = { offers: [{ id: "o1" }] };
    const notice = {
      changes: [{ field: "Location", from: "Old Clinic", to: "Capitol Clinic", emailSafe: false }],
      agencySections: ["Billing"],
      booked: [{ offerId: "o1", interpreterId: A, position: 1 }],
    };
    const result = await announceEdit({ id: REQ, title: "t", createdAt: new Date(), data: past }, notice, "Dana", { text: "hi", interpreterIds: [A] }, { past: true });
    assert.deepEqual(result, { notified: 0 });
    assert.deepEqual(sent, []);
    assert.deepEqual(notices, []);
    assert.ok(!activity().some((a) => a.kind === "agency_message"), "no message is sent on a past job");
    assert.ok(activity().some((a) => a.kind === "details_updated"), "the shared change line is still written");
    const audit = audits().find((a) => a.action === "past_job_edited");
    assert.equal(audit?.details, `requestId=${REQ}; changes=1; staffSections=1`);
    assert.ok(!JSON.stringify(audits()).includes("Capitol Clinic"));
  });
});

describe("the Record past booking panel", () => {
  it("says what it does and that no emails are sent", () => {
    const html = renderToStaticMarkup(
      React.createElement(DirectAssignPanel, { mode: "past", jobId: REQ, positionIndex: 1, showPosition: false, roster: [{ id: A, name: "Avery Brooks" }], fits: {}, offers: [], onAssigned: () => undefined }),
    );
    const text = html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ");
    assert.ok(text.includes("Record past booking"), text);
    assert.ok(text.includes("No emails are sent"), text);
    assert.ok(!text.includes("Directly assign interpreter"));
    assert.ok(!html.includes("—"));
  });
});
