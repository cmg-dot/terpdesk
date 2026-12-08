import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { agency, install, interpreter, reset, state } from "../availability/harness";

(globalThis as { React?: typeof React }).React = React;

/** The non-state hourly rate on the roster: agency staff only, saved on its own (State and King County are never written here). */

type Result = { success: true; nonStateRate: string } | { success: false; error: string; fieldError?: string };
let save: (input: { interpreterId: string; nonStateRate: string }) => Promise<Result>;

before(async () => {
  await install();
  save = (await import("@/app/actions/interpreterRates")).updateNonStateRate as unknown as typeof save;
});
beforeEach(reset);

const ID = "7b0e7a2c-2f4e-4b8e-9a51-3c1f0d2b4e61";
const NOT_ALLOWED = "You don't have permission to do this.";
const onRoster = () => { state.rows.agency_interpreters = [{ id: "c-1" }]; };
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);
const updated = (table: string) => state.updated.filter((u) => u.table === table).map((u) => u.set as Record<string, unknown>);

describe("who may save it", () => {
  it("only agency staff: an interpreter or nobody is refused before anything is read", async () => {
    assert.deepEqual(await save({ interpreterId: ID, nonStateRate: "55" }), { success: false, error: NOT_ALLOWED });
    state.session = interpreter(ID);
    assert.deepEqual(await save({ interpreterId: ID, nonStateRate: "55" }), { success: false, error: NOT_ALLOWED });
    assert.deepEqual(state.ops, []);
  });
  it("only for someone on this agency's approved roster, never by id alone", async () => {
    state.session = agency();
    state.rows.agency_interpreters = [];
    assert.deepEqual(await save({ interpreterId: ID, nonStateRate: "55" }), { success: false, error: "That interpreter isn't on your roster." });
    assert.deepEqual([state.inserted, state.updated], [[], []]);
  });
  it("refuses an amount it cannot store, saying what to type", async () => {
    state.session = agency();
    onRoster();
    const r = await save({ interpreterId: ID, nonStateRate: "55.555" });
    assert.equal(r.success, false);
    assert.equal(!r.success && r.fieldError, "Enter an amount like 55 or 55.50.");
    assert.deepEqual([state.inserted, state.updated], [[], []]);
  });
});

describe("what it writes", () => {
  it("updates only non_state_rate on the newest profile row, as money with two decimals", async () => {
    state.session = agency();
    onRoster();
    state.rows.interpreter_profiles = [{ id: "p-1" }];
    assert.deepEqual(await save({ interpreterId: ID, nonStateRate: "55.5" }), { success: true, nonStateRate: "55.50" });
    assert.deepEqual(updated("interpreter_profiles"), [{ nonStateRate: "55.50" }]);
  });
  it("clears it when the box is empty", async () => {
    state.session = agency();
    onRoster();
    state.rows.interpreter_profiles = [{ id: "p-1" }];
    assert.deepEqual(await save({ interpreterId: ID, nonStateRate: "" }), { success: true, nonStateRate: "" });
    assert.deepEqual(updated("interpreter_profiles"), [{ nonStateRate: null }]);
  });
  it("creates the profile row with only this rate when the interpreter has none yet", async () => {
    state.session = agency();
    onRoster();
    await save({ interpreterId: ID, nonStateRate: "61.25" });
    const [row] = inserted("interpreter_profiles");
    assert.deepEqual(Object.keys(row).sort(), ["id", "interpreterId", "nonStateRate"]);
    assert.deepEqual([row.interpreterId, row.nonStateRate], [ID, "61.25"]);
  });
  it("is audited with the interpreter id and the new rate only", async () => {
    state.session = agency();
    onRoster();
    state.rows.interpreter_profiles = [{ id: "p-1" }];
    await save({ interpreterId: ID, nonStateRate: "55.5" });
    const [audit] = inserted("audit_logs");
    assert.deepEqual([audit.action, audit.details], ["interpreter_rates_updated", `interpreterId=${ID}; nonStateRate=55.50`]);
  });
});

describe("the roster field", () => {
  const draw = async (initial: string) => {
    const { NonStateRateField } = await import("@/components/interpreters/NonStateRateField");
    return renderToStaticMarkup(React.createElement(NonStateRateField, { interpreterId: ID, name: "Jordan Ellis", initial }));
  };
  it("shows the rate per hour, or Not set, with a named edit button", async () => {
    assert.match(await draw("55.00"), /\$55\.00\/hr/);
    assert.match(await draw(""), /Not set/);
    assert.match(await draw("55.00"), /aria-label="Edit non-state rate for Jordan Ellis"/);
  });
  it("comes from a reader that only agency pages import", () => {
    const files = (dir: string): string[] => readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
    const users = files("src").filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith("roster.ts") && readFileSync(f, "utf8").includes("getRosterNonStateRates")).map((f) => f.replace(/\\/g, "/"));
    assert.ok(users.length > 0);
    for (const f of users) assert.ok(f.startsWith("src/app/(dashboard)/"), f);
  });
});
