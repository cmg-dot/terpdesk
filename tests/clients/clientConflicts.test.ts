import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, reset, state, agency, interpreter } from "../availability/harness";
import { CLIENT_BLOCK_REASON_LABEL, isClientBlockReason, maskProviderOne } from "@/lib/clientConflict";

(globalThis as { React?: typeof React }).React = React;

/**
 * Josie's item 3b (2026-12-18): a do-not-assign list per client, by the client's WA #. Warn-only: the offer form (and Auto-book, which uses
 * the same pick), Directly assign and Record past booking all show it; staff can still go ahead. Managed on the job's Staffing panel; listed
 * with the WA # masked on the interpreter's profile. Audit rows carry ids only.
 */

const REQ = "44444444-4444-4444-8444-444444444444";
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const BLOCK = "bbbbbbbb-0000-4000-8000-000000000001";
const WA = "123456789WA";
let rosterMember = true;

let getClientBlocks: (requestId: string) => Promise<{ success: boolean; blocks?: { id: string; interpreterId: string; reason: string | null }[]; hasWaNumber?: boolean }>;
let addClientBlock: (input: unknown) => Promise<{ success: boolean; error?: string }>;
let removeClientBlock: (input: unknown) => Promise<{ success: boolean; error?: string }>;
let blocksForInterpreter: (interpreterId: string) => Promise<{ id: string; client: string; reason: string | null }[]>;
let OfferComposer: (props: Record<string, unknown>) => React.ReactElement;
let ClientConflictWarning: (props: { name: string; reason: string | null }) => React.ReactElement;
let clientConflictTag: (conflicts: Record<string, string | null>, id: string) => string;

before(async () => {
  await install();
  mock.module("@/lib/rosterMember", { namedExports: { isRosterMember: async () => rosterMember } });
  mock.module("@/hooks/useAutoBookEligibility", { namedExports: { useAutoBookEligibility: () => ({ [A]: true }) } });
  ({ getClientBlocks, addClientBlock, removeClientBlock } = (await import("@/app/actions/clientBlocks")) as never);
  ({ blocksForInterpreter } = (await import("@/lib/clientBlocks")) as never);
  ({ OfferComposer } = (await import("@/components/requests/staffing/OfferComposer")) as never);
  ({ ClientConflictWarning, clientConflictTag } = (await import("@/components/requests/staffing/ClientConflictWarning")) as never);
});
beforeEach(() => {
  reset();
  rosterMember = true;
});

const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => (({ action, details }) => ({ action, details }))(i.values as { action: string; details: string }));
const job = (wa: string | null) => ({ data: { intake: wa ? { providerOneNumber: wa } : {} } });

describe("masking and reasons", () => {
  it("the WA # outside the job page: only its last six characters", () => {
    assert.equal(maskProviderOne(" 1234-5678 9wa "), "•••••6789WA");
    assert.equal(maskProviderOne("ABC"), "•••••");
    assert.equal(maskProviderOne(""), "");
  });
  it("a fixed set of reasons, never free text", () => {
    assert.deepEqual(Object.keys(CLIENT_BLOCK_REASON_LABEL), ["conflict_of_interest", "client_preference", "agency_decision", "other"]);
    assert.equal(isClientBlockReason("client_preference"), true);
    assert.equal(isClientBlockReason("Client is my cousin"), false);
  });
});

describe("getClientBlocks", () => {
  it("the list for the job's own WA # (agency staff only)", async () => {
    state.session = interpreter(A);
    assert.equal((await getClientBlocks(REQ)).success, false);
    assert.deepEqual(state.ops, []);
    state.session = agency();
    state.rows = { requests: [job(WA)], client_interpreter_blocks: [{ id: BLOCK, interpreterId: A, reason: "client_preference" }] };
    assert.deepEqual(await getClientBlocks(REQ), { success: true, hasWaNumber: true, blocks: [{ id: BLOCK, interpreterId: A, reason: "client_preference" }] });
  });
  it("no WA # on the job: no list; the table not there yet (0026 not applied): an empty list, not an error", async () => {
    state.session = agency();
    state.rows = { requests: [job(null)], client_interpreter_blocks: [{ id: BLOCK, interpreterId: A, reason: null }] };
    assert.deepEqual(await getClientBlocks(REQ), { success: true, hasWaNumber: false, blocks: [] });
    state.rows = { requests: [job(WA)] };
    state.failAlways.add("client_interpreter_blocks");
    assert.deepEqual(await getClientBlocks(REQ), { success: true, hasWaNumber: true, blocks: [] });
  });
});

describe("addClientBlock and removeClientBlock", () => {
  it("adds the interpreter for the job's client with a fixed reason; the audit holds ids only", async () => {
    state.session = agency();
    state.rows = { requests: [job(" 1234-5678 9wa ")] };
    state.returning = { client_interpreter_blocks: [{ id: BLOCK }] };
    const result = await addClientBlock({ requestId: REQ, interpreterId: A, reason: "conflict_of_interest" });
    assert.equal(result.success, true, result.error);
    const row = state.inserted.find((i) => i.table === "client_interpreter_blocks")?.values as Record<string, unknown>;
    assert.equal(row.providerOne, WA, "normalized");
    assert.equal(row.interpreterId, A);
    assert.equal(row.reason, "conflict_of_interest");
    assert.equal(row.agencyId, "agency-1");
    assert.deepEqual(audits(), [{ action: "client_block_added", details: `blockId=${BLOCK}; interpreterId=${A}` }]);
    assert.ok(!JSON.stringify(state.inserted.filter((i) => i.table !== "client_interpreter_blocks")).includes("6789"), "the WA # is never logged");
  });
  it("refuses a free-text reason, a job with no WA #, and someone not on the roster", async () => {
    state.session = agency();
    state.rows = { requests: [job(WA)] };
    assert.equal((await addClientBlock({ requestId: REQ, interpreterId: A, reason: "my cousin" })).success, false);
    state.rows = { requests: [job(null)] };
    assert.match((await addClientBlock({ requestId: REQ, interpreterId: A, reason: "other" })).error ?? "", /WA #/);
    state.rows = { requests: [job(WA)] };
    rosterMember = false;
    assert.match((await addClientBlock({ requestId: REQ, interpreterId: B, reason: "other" })).error ?? "", /roster/);
    assert.ok(!state.inserted.some((i) => i.table === "client_interpreter_blocks"));
  });
  it("removes by id (agency staff only); the audit holds ids only", async () => {
    state.session = interpreter(A);
    assert.equal((await removeClientBlock({ blockId: BLOCK })).success, false);
    state.session = agency();
    state.returning = { client_interpreter_blocks: [{ id: BLOCK, interpreterId: A }] };
    assert.equal((await removeClientBlock({ blockId: BLOCK })).success, true);
    assert.ok(state.ops.includes("delete:client_interpreter_blocks"));
    assert.deepEqual(audits(), [{ action: "client_block_removed", details: `blockId=${BLOCK}; interpreterId=${A}` }]);
  });
});

describe("the interpreter's profile list", () => {
  it("the WA # is masked; the plain number never leaves the server", async () => {
    state.rows = { client_interpreter_blocks: [{ id: BLOCK, providerOne: WA, reason: "other", createdAt: new Date("2026-12-18T00:00:00Z") }] };
    const list = await blocksForInterpreter(A);
    assert.deepEqual(list, [{ id: BLOCK, client: "•••••6789WA", reason: "other", createdAt: "2026-12-18T00:00:00.000Z" }]);
    assert.ok(!JSON.stringify(list).includes("12345"));
  });
});

describe("the warning in every flow", () => {
  it("the tag in the lists and the amber warning (warn-only)", () => {
    assert.equal(clientConflictTag({ [A]: "client_preference" }, A), "Client conflict");
    assert.equal(clientConflictTag({ [A]: "client_preference" }, B), "");
    const html = renderToStaticMarkup(React.createElement(ClientConflictWarning, { name: "Avery Brooks", reason: "client_preference" }));
    assert.match(html, /role="status"/);
    assert.ok(html.includes("Avery Brooks") && html.includes("Client preference") && html.includes("You can still go ahead"));
    assert.ok(!html.includes("—"));
  });

  it("the offer form shows it for the picked interpreter, right above Auto-book", () => {
    const view = { posIdx: 1, roster: [{ id: A, name: "Avery Brooks", email: "a@x.invalid" }], pastOffers: [], offerLocked: false, isSending: false, recipient: A, clientRequested: false, expiryHours: "1", expiryMinutes: "0" };
    const ctx = { requestId: REQ, fits: { [A]: "available" }, fitsLoading: false, fitsError: null, doNotBook: [], clientConflicts: { [A]: "conflict_of_interest" }, travelEligible: false, isAppointmentFinished: false, nowMs: 0 };
    const actions = new Proxy({}, { get: () => () => undefined });
    const html = renderToStaticMarkup(React.createElement(OfferComposer, { view, ctx, actions }));
    const warning = html.indexOf("data-client-conflict");
    assert.ok(warning > 0, "the warning");
    assert.ok(html.indexOf("data-auto-book") > warning, "above Auto-book, which uses the same pick");
  });

  it("Directly assign and Record past booking (one panel) tag and warn the same way", () => {
    const panel = readFileSync("src/components/requests/DirectAssignPanel.tsx", "utf8");
    assert.match(panel, /clientConflictTag\(clientConflicts, r\.id\)/);
    assert.match(panel, /<ClientConflictWarning name=\{person\.name\} reason=\{clientConflicts\[person\.id\] \?\? null\} \/>/);
    const open = readFileSync("src/components/requests/staffing/OpenPosition.tsx", "utf8");
    assert.match(open, /clientConflicts=\{ctx\.clientConflicts\}/);
  });
});

describe("zero PHI outside the agency's own screens", () => {
  it("interpreter views, job emails and notices never read the list or the lookup", () => {
    for (const file of ["src/lib/interpreterJobData.ts", "src/lib/jobSummary.ts", "src/lib/jobEmails.ts", "src/lib/lifecycleAlerts.ts", "src/lib/notifications.ts", "src/app/job-details/page.tsx"]) {
      const source = readFileSync(file, "utf8");
      assert.ok(!/clientBlocks|clientInterpreterBlocks|clientLookup/.test(source), file);
    }
  });
  it("the new server code never logs a value: only fixed labels go to logError", () => {
    for (const file of ["src/lib/clientBlocks.ts", "src/lib/clientLookup.ts", "src/app/actions/clientBlocks.ts", "src/app/actions/clientLookup.ts"]) {
      const source = readFileSync(file, "utf8");
      assert.ok(!/console\.(log|info|warn)/.test(source), file);
      for (const call of Array.from(source.matchAll(/logError\(([^,]+),/g))) assert.match(call[1].trim(), /^"[^"$]+"$/, `${file}: ${call[1]}`);
    }
  });
});
