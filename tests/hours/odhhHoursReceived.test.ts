import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { install, reset, state, agency, interpreter } from "../availability/harness";
import { stateHoursReported } from "@/lib/odhhHoursReceived";

/**
 * Josie's item 1 (2026-12-17): the interpreter's post-job "submit your ODHH hours" email is not sent once the state's hours are in:
 * a report waiting on the job for staff to pick the interpreter, an hours report in the Inbox with the job's SRN, or staff marking
 * "Hours received". On a team job one report may be the teammate's, so reports must cover everyone booked.
 */

const REQ = "44444444-4444-4444-8444-444444444444";
const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

describe("stateHoursReported", () => {
  it("staff marked the hours received", () => {
    assert.equal(stateHoursReported({ data: { intake: { odhhHoursReceived: true } }, bookedCount: 2, inboxReports: 0 }), true);
  });
  it("a solo job: one waiting report or one Inbox report is enough", () => {
    assert.equal(stateHoursReported({ data: { pendingVerifications: [{ id: "r1" }] }, bookedCount: 1, inboxReports: 0 }), true);
    assert.equal(stateHoursReported({ data: {}, bookedCount: 1, inboxReports: 1 }), true);
  });
  it("a team job needs a report per booked interpreter", () => {
    assert.equal(stateHoursReported({ data: {}, bookedCount: 2, inboxReports: 1 }), false);
    assert.equal(stateHoursReported({ data: { pendingVerifications: [{ id: "r1" }] }, bookedCount: 2, inboxReports: 1 }), true);
  });
  it("nothing reported, an unmarked job, or junk in the fields", () => {
    for (const data of [{}, { intake: { odhhHoursReceived: false } }, { intake: { odhhHoursReceived: "yes" } }, { pendingVerifications: "x" }, null]) {
      assert.equal(stateHoursReported({ data, bookedCount: 1, inboxReports: 0 }), false, JSON.stringify(data));
    }
  });
});

describe("the odhh-reminders cron", () => {
  let GET: (request: Request) => Promise<Response>;
  const sends: string[] = [];
  before(async () => {
    process.env.CRON_SECRET = "test-cron-secret";
    await install();
    mock.module("@/lib/jobEmails", { namedExports: { sendOdhhPostJobReminder: async (p: { to: string }) => void sends.push(p.to) } });
    ({ GET } = await import("@/app/api/cron/odhh-reminders/route"));
  });
  beforeEach(() => {
    reset();
    sends.length = 0;
  });
  const job = (data: Record<string, unknown>, interpreterId = ME) => ({
    requestId: REQ,
    interpreterId,
    offerStatus: "accepted",
    status: "booked",
    canceledAt: null,
    billingStatus: null,
    createdAt: new Date(),
    title: "t",
    data: { intake: { program: "WA ODHH", odhhSrn: "202788452" }, startsAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), endsAt: new Date(Date.now() - 2 * 3_600_000).toISOString(), ...data },
  });
  const run = async () => (await (await GET(new Request("https://x/api/cron/odhh-reminders", { headers: { authorization: "Bearer test-cron-secret" } }))).json()) as { skipped: number };

  it("an Inbox hours report with the job's SRN stops the reminder before anyone is emailed or claimed", async () => {
    state.rows = { offers: [job({})], timesheets: [], interpreters: [{ email: "terp@example.invalid" }] };
    state.counts = { agency_inbox: 1 };
    const result = await run();
    assert.equal(result.skipped, 1);
    assert.ok(!state.ops.includes("select:interpreters") && !state.ops.includes("execute"), state.ops.join(","));
    assert.deepEqual(sends, []);
  });

  it("a report waiting on the job, or staff's mark, stops it too", async () => {
    for (const data of [{ pendingVerifications: [{ id: "r1" }] }, { intake: { program: "WA ODHH", odhhHoursReceived: true } }]) {
      reset();
      state.rows = { offers: [job(data)], timesheets: [], interpreters: [{ email: "terp@example.invalid" }] };
      state.counts = { agency_inbox: 0 };
      assert.equal((await run()).skipped, 1);
      assert.ok(!state.ops.includes("select:interpreters"));
    }
  });

  it("a team job with one Inbox report still reminds (the report may be the teammate's)", async () => {
    state.rows = { offers: [job({}), job({}, OTHER)], timesheets: [], interpreters: [{ email: "terp@example.invalid" }] };
    state.counts = { agency_inbox: 1 };
    await run();
    assert.ok(state.ops.includes("select:interpreters"), "it went on to email");
  });
});

describe("OdhhHoursReceivedToggle", () => {
  it("an accessible switch that says what it stops", async () => {
    const React = await import("react");
    (globalThis as { React?: unknown }).React = React;
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { OdhhHoursReceivedToggle } = await import("@/components/requests/staffing/OdhhHoursReceivedToggle");
    const html = (received: boolean) => renderToStaticMarkup(React.createElement(OdhhHoursReceivedToggle, { requestId: REQ, received, onSaved: () => undefined }));
    assert.match(html(false), /role="switch" aria-checked="false" aria-labelledby="hours-received-/);
    assert.match(html(false), /State hours received/);
    assert.match(html(true), /aria-checked="true"/);
    assert.match(html(true), /submit your ODHH hours/);
  });
});

describe("setOdhhHoursReceived (staff)", () => {
  let setOdhhHoursReceived: (input: { requestId: string; received: boolean }) => Promise<{ success: boolean; error?: string; received?: boolean }>;
  before(async () => {
    await install();
    ({ setOdhhHoursReceived } = await import("@/app/actions/odhhHoursReceived"));
  });
  beforeEach(() => reset());

  it("agency staff only, and nothing is read for anyone else", async () => {
    for (const session of [null, interpreter(ME)]) {
      state.session = session;
      assert.equal((await setOdhhHoursReceived({ requestId: REQ, received: true })).success, false);
      assert.deepEqual(state.ops, []);
    }
  });
  it("only a state job, and only the mark changes", async () => {
    state.session = agency();
    state.rows = { requests: [{ data: { intake: { program: "Agency" } } }] };
    assert.equal((await setOdhhHoursReceived({ requestId: REQ, received: true })).success, false);
    assert.ok(!state.ops.includes("update:requests"));

    reset();
    state.session = agency();
    state.rows = { requests: [{ data: { intake: { program: "WA ODHH" } } }] };
    assert.deepEqual(await setOdhhHoursReceived({ requestId: REQ, received: true }), { success: true, received: true });
    assert.equal(state.updated.filter((u) => u.table === "requests").length, 1);
  });
  it("refuses a request id that is not a uuid", async () => {
    state.session = agency();
    assert.equal((await setOdhhHoursReceived({ requestId: "x", received: true })).success, false);
  });
});
