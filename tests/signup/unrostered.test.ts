import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { install, renderWhere, reset, state } from "../availability/harness";

/** The owner's read-only list of accounts the old open sign-up made that are on no roster. */

type Row = { userId: string; interpreterId: string; createdAt: string };
let read: () => Promise<Row[]>;

before(async () => {
  await install();
  read = (await import("@/lib/signup/unrostered")).readUnrosteredOpenSignups;
});
beforeEach(reset);

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const P1 = "33333333-3333-4333-8333-333333333333";
const P2 = "44444444-4444-4444-8444-444444444444";
const made = new Date("2026-10-01T12:00:00Z");

describe("readUnrosteredOpenSignups", () => {
  it("lists old open sign-ups whose profile is on no approved roster, as ids and a date only", async () => {
    state.rows.audit_logs = [{ userId: U1, createdAt: made }, { userId: U2, createdAt: made }, { userId: null, createdAt: made }];
    state.rows.interpreters = [{ id: P1, userId: U1 }, { id: P2, userId: U2 }];
    state.rows.agency_interpreters = [{ interpreterId: P2 }];
    assert.deepEqual(await read(), [{ userId: U1, interpreterId: P1, createdAt: made.toISOString() }]);
    const actions = state.wheres.find((w) => w.table === "audit_logs");
    assert.ok(actions);
    assert.deepEqual((await renderWhere(actions.condition)).params, ["interpreter_registered"]);
    const roster = state.wheres.find((w) => w.table === "agency_interpreters");
    assert.ok(roster);
    assert.ok((await renderWhere(roster.condition)).params.includes("approved"));
    assert.deepEqual(state.selects.map((s) => s.fields), [["userId", "createdAt"], ["id", "userId"], ["interpreterId"]], "no names or addresses are read");
  });
  it("is empty without asking further when there are none, and writes nothing", async () => {
    assert.deepEqual(await read(), []);
    assert.deepEqual(state.ops, ["select:audit_logs"]);
  });
  it("the script names the database, prints ids only and cannot write", () => {
    const script = readFileSync(join(process.cwd(), "scripts", "report-unrostered-accounts.ts"), "utf8");
    assert.ok(script.includes("Database:") && script.includes("readUnrosteredOpenSignups"));
    assert.ok(!/\.(insert|update|delete)\(|email/i.test(script));
    assert.ok(readFileSync(join(process.cwd(), "package.json"), "utf8").includes('"report:unrostered": "tsx scripts/report-unrostered-accounts.ts"'));
  });
});
