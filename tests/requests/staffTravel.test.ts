import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getTableName } from "drizzle-orm";
import type { Table } from "drizzle-orm";
import { staffTravelColumns } from "@/lib/acceptAnswers";
import { bookInterpreterDirectly } from "@/lib/directAssignment";
import type { DbTx } from "@/lib/positionClaim";
import { assignInterpreterDirectlySchema } from "@/lib/validation/directAssign";
import { StaffTravelField } from "@/components/requests/staffing/StaffTravelField";

(globalThis as { React?: typeof React }).React = React;

/**
 * Josie's item 4 (2026-12-17): Directly assign and Auto-book can record the interpreter's travel time, the same answer an interpreter gives
 * when accepting (ODHH in-person or hybrid jobs only), saved in the same offer columns. Optional: left blank, nothing is recorded.
 */

const REQ = "7d1b5fac-174e-4017-81d9-da31d16f69ac";
const ID = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const times = { startsAt: "2027-01-15T17:00:00.000Z", endsAt: "2027-01-15T18:30:00.000Z" };
const odhhInPerson = { ...times, intake: { program: "WA ODHH" }, details: { format: "In person" }, onsite: { address: "1115 Washington St SE, Olympia" } };
const odhhVirtual = { ...times, intake: { program: "WA ODHH" }, details: { format: "Virtual", meetingLink: "https://zoom.us/j/1" } };

describe("staffTravelColumns", () => {
  it("an eligible job: yes with a time, or no", () => {
    assert.deepEqual(staffTravelColumns({ travel: "yes", travelHours: "1", travelMinutes: "30" }, true), { ok: true, columns: { travelRequested: true, travelMinutes: 90 } });
    assert.deepEqual(staffTravelColumns({ travel: "no" }, true), { ok: true, columns: { travelRequested: false, travelMinutes: null } });
  });
  it("left blank, or a job that never asks about travel: nothing recorded", () => {
    assert.deepEqual(staffTravelColumns({}, true), { ok: true, columns: {} });
    assert.deepEqual(staffTravelColumns(undefined, true), { ok: true, columns: {} });
    assert.deepEqual(staffTravelColumns({ travel: "yes", travelHours: "2" }, false), { ok: true, columns: {} });
  });
  it("yes without a usable time is refused with the interpreter's own messages", () => {
    assert.deepEqual(staffTravelColumns({ travel: "yes" }, true), { ok: false, error: "Enter how much travel time you need." });
    assert.equal(staffTravelColumns({ travel: "yes", travelMinutes: "75" }, true).ok, false);
  });
});

describe("the booking core saves the answer", () => {
  function fakeTx(data: Record<string, unknown>) {
    const inserted: Record<string, unknown>[] = [];
    const rowsFor = (t: Table) => (getTableName(t) === "requests" ? [{ status: "open", data, createdAt: new Date("2026-12-01T00:00:00Z") }] : []);
    const tx = {
      select: () => ({ from: (t: Table) => ({ where: () => Object.assign(Promise.resolve(rowsFor(t)), { for: async () => rowsFor(t) }) }) }),
      insert: () => ({ values: (v: Record<string, unknown>) => (inserted.push(v), { returning: async () => [{ id: "00000000-0000-4000-8000-000000000001" }] }) }),
      update: () => ({ set: () => ({ where: async () => [] }) }),
    };
    return { tx: tx as unknown as DbTx, inserted };
  }
  const base = { requestId: REQ, interpreterId: ID, interpreterName: "Avery", positionIndex: 1, now: new Date("2026-12-17T00:00:00Z") };

  it("on an ODHH in-person job", async () => {
    const { tx, inserted } = fakeTx(odhhInPerson);
    const outcome = await bookInterpreterDirectly(tx, { ...base, travel: { travel: "yes", travelHours: "0", travelMinutes: "45" } });
    assert.equal(outcome.ok, true);
    assert.equal(inserted[0].travelRequested, true);
    assert.equal(inserted[0].travelMinutes, 45);
  });
  it("never on a job that doesn't ask about travel", async () => {
    const { tx, inserted } = fakeTx(odhhVirtual);
    await bookInterpreterDirectly(tx, { ...base, travel: { travel: "yes", travelHours: "1" } });
    assert.ok(!("travelRequested" in inserted[0]));
  });
  it("a bad answer books nobody", async () => {
    const { tx, inserted } = fakeTx(odhhInPerson);
    const outcome = await bookInterpreterDirectly(tx, { ...base, travel: { travel: "yes" } });
    assert.deepEqual(outcome, { ok: false, error: "Enter how much travel time you need." });
    assert.equal(inserted.length, 0);
  });
});

describe("the request schema and the field", () => {
  it("the action takes the travel answer", () => {
    const parsed = assignInterpreterDirectlySchema.parse({ jobId: REQ, interpreterId: ID, travel: { travel: "yes", travelHours: "1", travelMinutes: "0" } });
    assert.deepEqual(parsed.travel, { travel: "yes", travelHours: "1", travelMinutes: "0" });
    assert.equal(assignInterpreterDirectlySchema.safeParse({ jobId: REQ, interpreterId: ID, travel: { travel: "maybe" } }).success, false);
  });
  it("asks like the interpreter's accept dialog, and says it is optional", () => {
    const html = renderToStaticMarkup(React.createElement(StaffTravelField, { value: { travel: "yes", travelHours: "", travelMinutes: "" }, onChange: () => undefined }));
    assert.match(html, /Travel time/);
    assert.match(html, /optional/i);
    assert.match(html, /aria-label="Travel hours"/);
    assert.match(html, /aria-label="Travel minutes"/);
  });
});
