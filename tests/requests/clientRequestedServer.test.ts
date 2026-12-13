import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableName } from "drizzle-orm";
import type { Table } from "drizzle-orm";
import { bookInterpreterDirectly } from "@/lib/directAssignment";
import type { DbTx } from "@/lib/positionClaim";
import { buildOfferEmail } from "@/lib/jobEmails";
import { summarizeJob } from "@/lib/jobSummary";
import { createOfferSchema } from "@/lib/validation/createOffer";
import { assignInterpreterDirectlySchema } from "@/lib/validation/directAssign";

/** "Client requested" on the server: saved with a direct assignment (and an offer), and the one line in the offer email. */

const ID = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const OTHER = "6a0366e6-8893-40d7-bf3d-642a2390430c";
const REQ = "7d1b5fac-174e-4017-81d9-da31d16f69ac";

describe("the offer email", () => {
  const job = {
    id: REQ,
    title: "Cardiology follow-up",
    createdAt: new Date("2026-11-30T00:00:00Z"),
    data: {
      startsAt: "2027-01-15T17:00:00.000Z",
      endsAt: "2027-01-15T18:30:00.000Z",
      reference: "APT-4471",
      intake: { requestedInterpreter: "Kimberly Page" },
      details: { format: "In person", setting: "Medical", timeZone: "America/Los_Angeles", deafParticipant: "Jordan Q. Client" },
      onsite: { venue: "Harborview Pavilion", address: "1200 Pine Street" },
    },
  };
  const LINE = "The client asked for you by name.";
  const PRIVATE = ["Jordan Q. Client", "APT-4471", "1200 Pine Street", "Harborview Pavilion", "Kimberly Page"];
  it("says the client asked for them by name, in the HTML and the text", () => {
    const email = buildOfferEmail(summarizeJob(job as never), "https://x.test/a", "https://x.test/d", null, null, { clientRequested: true });
    assert.ok(email.html.includes(LINE) && email.text.includes(LINE));
    for (const body of [email.subject, email.html, email.text]) {
      for (const secret of PRIVATE) assert.ok(!body.includes(secret), secret);
      assert.ok(!body.includes("—"), "no em dash");
    }
  });
  it("no flag, no line", () => {
    const email = buildOfferEmail(summarizeJob(job as never), "https://x.test/a", "https://x.test/d", null);
    assert.ok(!email.html.includes(LINE) && !email.text.includes(LINE));
  });
});

describe("the request schemas", () => {
  it("take clientRequested as true, false or nothing", () => {
    const offer = { requestId: REQ, interpreterId: ID, expiresInMinutes: 60 };
    assert.equal(createOfferSchema.parse({ ...offer, clientRequested: true }).clientRequested, true);
    assert.equal(createOfferSchema.parse({ ...offer, clientRequested: false }).clientRequested, false);
    assert.equal(createOfferSchema.parse(offer).clientRequested, undefined);
    assert.equal(assignInterpreterDirectlySchema.parse({ jobId: REQ, interpreterId: ID, clientRequested: true }).clientRequested, true);
    assert.equal(assignInterpreterDirectlySchema.parse({ jobId: REQ, interpreterId: ID }).clientRequested, undefined);
  });
});

/** A transaction stand-in: the request row it locks, no other offers, and the request update it records. */
function fakeTx(data: Record<string, unknown>) {
  const updates: Record<string, unknown>[] = [];
  const rowsFor = (t: Table) => (getTableName(t) === "requests" ? [{ status: "open", data, createdAt: new Date("2026-12-01T00:00:00Z") }] : []);
  const tx = {
    select: () => ({
      from: (t: Table) => ({
        where: () => Object.assign(Promise.resolve(rowsFor(t)), { for: async () => rowsFor(t) }),
      }),
    }),
    insert: () => ({ values: () => ({ returning: async () => [{ id: "00000000-0000-4000-8000-000000000001" }] }) }),
    update: (t: Table) => ({
      set: (set: Record<string, unknown>) => {
        if (getTableName(t) === "requests") updates.push(set);
        return { where: async () => [] };
      },
    }),
  };
  return { tx: tx as unknown as DbTx, updates };
}

const future = { startsAt: "2027-01-15T17:00:00.000Z", endsAt: "2027-01-15T18:30:00.000Z" };
const book = async (data: Record<string, unknown>, clientRequested?: boolean) => {
  const { tx, updates } = fakeTx(data);
  const outcome = await bookInterpreterDirectly(tx, { requestId: REQ, interpreterId: ID, interpreterName: "Kimberly Page", positionIndex: 1, now: new Date("2026-12-13T00:00:00Z"), ...(clientRequested === undefined ? {} : { clientRequested }) });
  assert.equal(outcome.ok, true, JSON.stringify(outcome));
  return (updates[0]?.data ?? {}) as Record<string, unknown>;
};

describe("bookInterpreterDirectly and the flag", () => {
  it("ticked: saved for this interpreter, keeping another interpreter's", async () => {
    const saved = await book({ ...future, clientRequested: { [OTHER]: true } }, true);
    assert.deepEqual(saved.clientRequested, { [OTHER]: true, [ID]: true });
  });
  it("unticked: cleared for this interpreter only", async () => {
    const saved = await book({ ...future, clientRequested: { [OTHER]: true, [ID]: true } }, false);
    assert.deepEqual(saved.clientRequested, { [OTHER]: true });
  });
  it("not given (auto-book, older callers): left as it was", async () => {
    const saved = await book({ ...future, clientRequested: { [ID]: true } });
    assert.deepEqual(saved.clientRequested, { [ID]: true });
  });
});
