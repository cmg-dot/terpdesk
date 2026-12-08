import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { agency, install, renderWhere, reset, state } from "../availability/harness";

/** Agency tools reach roster interpreters only: an unconnected (standalone) interpreter cannot be offered, probed or named. */

type Result = { success: boolean; error?: string };
type Fit = { fit: string };
type Fn<A extends unknown[], R> = (...args: A) => Promise<R>;

let isRosterMember: Fn<[string | string[], { activeOnly?: boolean }?], boolean>;
let NOT_ON_ROSTER: string;
let createOffer: Fn<[Record<string, unknown>], Result>;
let dispatch: (request: Request) => Promise<Response>;
let checkFit: Fn<[Record<string, unknown>], Fit>;
let fitForJob: Fn<[Record<string, unknown>], Record<string, string>>;
let addExternal: Fn<[Record<string, unknown>], Result>;

before(async () => {
  await install();
  const roster = (await import("@/lib/rosterMember")) as unknown as { isRosterMember: typeof isRosterMember; NOT_ON_ROSTER_MESSAGE: string };
  ({ isRosterMember } = roster);
  NOT_ON_ROSTER = roster.NOT_ON_ROSTER_MESSAGE;
  createOffer = ((await import("@/app/actions/createOffer")) as unknown as { createOffer: typeof createOffer }).createOffer;
  dispatch = ((await import("@/app/api/offers/dispatch/route")) as unknown as { POST: typeof dispatch }).POST;
  const fit = (await import("@/app/actions/interpreterFit")) as unknown as { checkInterpreterFit: typeof checkFit; getInterpretersFitForJob: typeof fitForJob };
  ({ checkInterpreterFit: checkFit, getInterpretersFitForJob: fitForJob } = fit);
  addExternal = ((await import("@/app/actions/addExternalInterpreter")) as unknown as { addExternalInterpreter: typeof addExternal }).addExternalInterpreter;
});
beforeEach(() => {
  reset();
  state.session = agency();
});

const ID = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const REQ = "6908c616-3ea4-477d-ad5c-b0b0cdf643b3";
const TABLE = "agency_interpreters";
const START = "2026-12-07T17:00:00.000Z";
const END = "2026-12-07T18:00:00.000Z";
const offer = { requestId: REQ, interpreterId: ID, expiresInMinutes: 60, positionIndex: 1 };
const fitParams = { interpreterId: ID, jobStartsAtUtc: START, jobEndsAtUtc: END };
const rosterWhere = async () => {
  const sent = state.wheres.find((w) => w.table === TABLE);
  assert.ok(sent, "the roster was asked");
  return renderWhere(sent.condition);
};
const calendarReads = () => state.ops.filter((op) => /offers|busy_blocks|personal_jobs|availability/.test(op));

describe("isRosterMember", () => {
  it("asks for an approved row of this agency, and adds active only when asked", async () => {
    state.rows[TABLE] = [{ interpreterId: ID }];
    assert.equal(await isRosterMember(ID), true);
    const loose = await rosterWhere();
    assert.deepEqual(loose.params, ["agency-1", "approved", ID]);
    reset();
    assert.equal(await isRosterMember(ID, { activeOnly: true }), false);
    assert.deepEqual((await rosterWhere()).params, ["agency-1", "approved", ID, true]);
  });
  it("ignores ids that are not UUIDs, without a query", async () => {
    state.rows[TABLE] = [{ interpreterId: ID }];
    assert.equal(await isRosterMember(["terp-new", "x"]), false);
    assert.deepEqual(state.ops.filter((op) => op.startsWith("select:")), []);
  });
  it("lets a failed read throw", async () => {
    state.errors[TABLE] = new Error("boom");
    await assert.rejects(() => isRosterMember(ID), /boom/);
  });
});

describe("offers", () => {
  it("createOffer refuses a non-roster interpreter before any other read, and inserts nothing", async () => {
    assert.deepEqual(await createOffer(offer), { success: false, error: NOT_ON_ROSTER });
    assert.ok(!state.ops.includes("insert:offers") && !state.ops.includes("select:requests"));
    assert.deepEqual((await rosterWhere()).params, ["agency-1", "approved", ID, true]);
  });
  it("createOffer lets a roster interpreter through to the usual checks", async () => {
    state.rows[TABLE] = [{ interpreterId: ID }];
    assert.deepEqual(await createOffer(offer), { success: false, error: "This request no longer exists." });
  });
  it("a failed roster read refuses the offer and sends nothing", async () => {
    state.errors[TABLE] = new Error("boom");
    assert.deepEqual(await createOffer(offer), { success: false, error: "We couldn't check the roster, so the offer wasn't sent. Please try again." });
    assert.ok(!state.ops.includes("insert:offers"));
  });
  it("dispatch answers 400 with the same message and reads no interpreter email", async () => {
    const sent = await dispatch(new Request("http://localhost/api/offers/dispatch", { method: "POST", body: JSON.stringify({ interpreterId: ID, requestId: REQ }) }));
    assert.equal(sent.status, 400);
    assert.deepEqual(await sent.json(), { success: false, error: NOT_ON_ROSTER });
    assert.ok(!state.ops.includes("select:interpreters") && !state.ops.includes("select:requests"));
  });
});

describe("the fit check", () => {
  it("answers not_shared for a non-roster id without reading anyone's calendar", async () => {
    state.rows.busy_blocks = [{ id: "b1" }];
    assert.deepEqual(await checkFit(fitParams), { fit: "not_shared" });
    assert.deepEqual(calendarReads(), []);
    assert.deepEqual((await rosterWhere()).params, ["agency-1", "approved", ID], "any approved entry, archived or not");
  });
  it("answers the same for each id of a job's fit list", async () => {
    state.rows.busy_blocks = [{ id: "b1" }];
    assert.deepEqual(await fitForJob({ interpreterIds: [ID], jobStartsAtUtc: START, jobEndsAtUtc: END }), { [ID]: "not_shared" });
    assert.deepEqual(calendarReads(), []);
  });
  it("is unchanged for a roster interpreter: a clash still comes first", async () => {
    state.rows[TABLE] = [{ interpreterId: ID }];
    state.rows.busy_blocks = [{ id: "b1" }];
    assert.deepEqual(await checkFit(fitParams), { fit: "unavailable" });
  });
});

describe("add external interpreter", () => {
  const form = { name: "New Person", email: "taken@example.invalid" };
  const existing = { id: ID, name: "Hidden Person", email: form.email };
  it("an off-roster address in use never names the person", async () => {
    state.rows.interpreters = [existing];
    const result = await addExternal(form);
    // Neutral: it does not say whether the address has an account or a profile (roster-access design).
    assert.deepEqual(result, { success: false, error: "We can't add that address. If they already use terpDESK, ask them to join with your join code." });
    assert.ok(!JSON.stringify(result).includes("Hidden"));
    assert.ok(!state.ops.some((op) => op.startsWith("insert:")));
  });
  it("an on-roster address keeps today's message", async () => {
    state.rows.interpreters = [existing];
    state.rows[TABLE] = [{ interpreterId: ID }];
    assert.deepEqual(await addExternal(form), { success: false, error: `An interpreter with email "${form.email}" is already on the roster (Hidden Person).` });
  });
});

describe("surfaces", () => {
  const read = (...parts: string[]): string => readFileSync(join(process.cwd(), "src", ...parts), "utf8");
  it("createShadowInterpreter, a callable action nobody used, is gone", () => {
    assert.equal(existsSync(join(process.cwd(), "src", "app", "actions", "createShadowInterpreter.ts")), false);
  });
  it("the surfaces that were already roster-only stay that way", () => {
    assert.match(read("lib", "roster.ts"), /eq\(agencyInterpreters\.status, "approved"\)/);
    assert.match(read("lib", "directBookingFlow.ts"), /getRosterInterpreters\(DEFAULT_AGENCY_ID, \{ activeOnly: true \}\)/);
    for (const file of [["lib", "verificationAssignment.ts"], ["lib", "jobImport", "roster.ts"], ["lib", "workbookImport", "persist.ts"], ["lib", "agencyInterpreterView.ts"], ["lib", "staffInsuranceAccess.ts"], ["app", "actions", "websiteProfiles.ts"]]) {
      assert.match(read(...file), /agencyInterpreters\.status, "approved"/, file.join("/"));
    }
  });
});
