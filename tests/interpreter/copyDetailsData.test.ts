import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { interpreterJobView } from "@/lib/interpreterJobData";
import { jobDetailsFor } from "@/lib/jobSummary";
import { install, renderWhere, reset, state } from "../availability/harness";

/**
 * What "Copy job details" is built from on each page: the app's job view (the state's billing organization), the magic link's details
 * (the SRN and a clean organization) and its team (positions and the other booked interpreters' names, read only).
 */

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const REQUEST = "44444444-4444-4444-8444-444444444444";

describe("the app's job view: billingOrganization", () => {
  it("a state job's billing organization, cleaned of the contact's name", () => {
    const data = { intake: { program: "wa_odhh" }, requester: { billOrg: "TAKEUCHI, RENEE - DVR", org: "Rebecca Rodriguez" } };
    for (const access of ["booked", "offer"] as const) assert.equal(interpreterJobView(data, access).billingOrganization, "DVR");
  });
  it("none on a job that is not a state job", () => {
    assert.equal(interpreterJobView({ intake: { program: "Agency" }, requester: { billOrg: "Seattle Children's Hospital" } }, "booked").billingOrganization, null);
  });
});

describe("the magic link's details: srn and organization", () => {
  const details = (data: unknown) => jobDetailsFor({ id: REQUEST, title: null, createdAt: null, data });
  it("the SRN as stored, and the requester's organization when it is clearly one", () => {
    const d = details({ intake: { odhhSrn: " 202787458 " }, requester: { org: "Seattle Children's Hospital" } });
    assert.equal(d.srn, "202787458");
    assert.equal(d.organization, "Seattle Children's Hospital");
  });
  it("no SRN on other jobs, and never a person's name as the organization", () => {
    const d = details({ requester: { org: "Jane Doe" } });
    assert.equal(d.srn, null);
    assert.equal(d.organization, null);
  });
});

describe("copyTeamFor (magic link)", () => {
  let copyTeamFor: (requestId: string, interpreterId: string) => Promise<{ positions: number; names: string[] } | null>;
  before(async () => {
    await install();
    ({ copyTeamFor } = await import("@/lib/teamContacts"));
  });
  beforeEach(() => reset());
  const writes = () => state.ops.filter((op) => !op.startsWith("select:") && op !== "execute");

  it("a solo job has no team, and the offers are never read", async () => {
    state.rows = { requests: [{ data: { slotCount: 1 } }] };
    assert.equal(await copyTeamFor(REQUEST, ME), null);
    assert.ok(!state.ops.includes("select:offers"));
  });

  it("a team job: its positions and the OTHER booked interpreters' names only (never their email)", async () => {
    state.rows = {
      requests: [{ data: { slotCount: 2, offerPositions: { "o-2": 2 } } }],
      offers: [{ offerId: "o-2", interpreterId: OTHER, email: "jordan@example.invalid" }],
      interpreters: [{ name: "Jordan Lee" }],
    };
    const team = await copyTeamFor(REQUEST, ME);
    assert.deepEqual(team, { positions: 2, names: ["Jordan Lee"] });
    assert.ok(!JSON.stringify(team).includes("@"));
    const where = await renderWhere(state.wheres.find((w) => w.table === "offers")?.condition);
    assert.ok(where.params.includes(REQUEST) && where.params.includes(ME) && where.params.includes("accepted"), "this job, accepted, not me");
    assert.deepEqual(writes(), []);
  });

  it("a team job nobody else has accepted yet", async () => {
    state.rows = { requests: [{ data: { slotCount: 2 } }], offers: [] };
    assert.deepEqual(await copyTeamFor(REQUEST, ME), { positions: 2, names: [] });
  });
});

describe("both pages use the shared helper", () => {
  const source = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
  it("the magic link renders the button with the link's own job and interpreter", () => {
    const page = source("app", "job-details", "page.tsx");
    assert.match(page, /copyTeamFor\(access\.requestId, access\.interpreterId\)/);
    assert.match(page, /<CopyJobDetailsButton text=\{jobCopyText\(/);
  });
  it("the app page passes the SRN, the billing organization and the team", () => {
    const copy = source("components", "interpreter", "JobCopyDetails.tsx");
    assert.match(copy, /getMyTeamContacts\(offerId\)/);
    const page = source("app", "(interpreter)", "jobs", "[id]", "page.tsx");
    assert.match(page, /<JobCopyDetails/);
    assert.match(page, /srn: job\.data\?\.intake\?\.odhhSrn/);
    assert.match(page, /billingOrganization: job\.billingOrganization/);
    // The page reads jobs through the context, which copies each field by name: both organizations must survive it.
    const context = source("context", "InterpreterJobsContext.tsx");
    assert.match(context, /billingOrganization: o\.billingOrganization/);
    assert.match(context, /organization: o\.organization/);
  });
});
