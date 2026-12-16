import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { agency, install, interpreter, renderWhere, reset, state } from "../availability/harness";

/**
 * The one read-only addition: an interpreter's own questions on one job. The app scopes it to the session's interpreter and their own
 * offer; the magic link to the link's interpreter and job. It never writes and never returns anyone else's question or any answer.
 */

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const OFFER = "33333333-3333-4333-8333-333333333333";
const REQUEST = "44444444-4444-4444-8444-444444444444";
const clarifications = [
  { id: "q-mine", interpreterId: ME, interpreterName: "Avery", question: "Parking?", askedAt: "2026-12-15T09:00:00Z", answer: "Lot B.", answeredAt: "2026-12-15T09:30:00Z", answeredBy: "Dana" },
  { id: "q-theirs", interpreterId: OTHER, interpreterName: "Jordan", question: "Suite?", askedAt: "2026-12-15T10:00:00Z" },
];

type Questions = { success: true; questions: unknown[] } | { success: false; error: string };
let getMyJobQuestions: (offerId: string) => Promise<Questions>;
let listOwnQuestions: (requestId: string, interpreterId: string) => Promise<unknown[]>;

before(async () => {
  await install();
  ({ getMyJobQuestions } = (await import("@/app/actions/jobMessages")) as unknown as { getMyJobQuestions: typeof getMyJobQuestions });
  ({ listOwnQuestions } = await import("@/lib/ownQuestions"));
});
beforeEach(() => reset());

const writes = () => state.ops.filter((op) => !op.startsWith("select:") && op !== "execute");

describe("getMyJobQuestions (app)", () => {
  it("refuses anyone who is not a signed-in interpreter, and reads nothing", async () => {
    for (const session of [null, agency()]) {
      state.session = session;
      const r = await getMyJobQuestions(OFFER);
      assert.equal(r.success, false);
      assert.deepEqual(state.ops, []);
    }
  });

  it("an offer that is not theirs (or not an id) is an unknown job, and the request is never read", async () => {
    state.session = interpreter(ME);
    assert.deepEqual(await getMyJobQuestions("x"), { success: false, error: "Unknown job." });
    state.rows = { offers: [], requests: [{ clarifications }] };
    assert.deepEqual(await getMyJobQuestions(OFFER), { success: false, error: "Unknown job." });
    const where = await renderWhere(state.wheres.find((w) => w.table === "offers")?.condition);
    assert.ok(where.params.includes(OFFER) && where.params.includes(ME), "scoped to this offer AND this interpreter");
    assert.ok(!state.ops.includes("select:requests"));
  });

  it("their own questions only: id, text and time, from their own offer's request", async () => {
    state.session = interpreter(ME);
    state.rows = { offers: [{ requestId: REQUEST }], requests: [{ clarifications }] };
    assert.deepEqual(await getMyJobQuestions(OFFER), { success: true, questions: [{ id: "q-mine", question: "Parking?", askedAt: "2026-12-15T09:00:00Z" }] });
    const where = await renderWhere(state.wheres.find((w) => w.table === "requests")?.condition);
    assert.deepEqual(where.params, [REQUEST]);
    assert.deepEqual(state.selects.find((s) => s.table === "requests")?.fields, ["clarifications"], "reads only the questions, never the whole job");
    assert.deepEqual(writes(), []);
  });
});

describe("listOwnQuestions (magic link)", () => {
  it("reads the named request and keeps only the named interpreter's questions", async () => {
    state.rows = { requests: [{ clarifications }] };
    assert.deepEqual(await listOwnQuestions(REQUEST, OTHER), [{ id: "q-theirs", question: "Suite?", askedAt: "2026-12-15T10:00:00Z" }]);
    assert.deepEqual((await renderWhere(state.wheres[0].condition)).params, [REQUEST]);
    assert.deepEqual(writes(), []);
  });

  it("the job-details page asks with the link's own request and interpreter", () => {
    const page = readFileSync(join(process.cwd(), "src", "app", "job-details", "page.tsx"), "utf8");
    assert.match(page, /listOwnQuestions\(access\.requestId, access\.interpreterId\)/);
  });
});
