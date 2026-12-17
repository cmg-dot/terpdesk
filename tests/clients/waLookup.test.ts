import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { install, renderWhere, reset, state, agency, interpreter } from "../availability/harness";

(globalThis as { React?: typeof React }).React = React;

/**
 * Josie's item 3a (2026-12-18): the same WA # means the same client, so the name and date of birth come from the most recent previous job
 * with that WA #. An intake email fills only empty fields (and only when the earlier jobs agree); staff typing a WA # get a prompt, never
 * a silent overwrite; earlier jobs that disagree are flagged. Staff only; the values are never logged.
 */

const REQ = "44444444-4444-4444-8444-444444444444";
const WA = "123456789WA";
const NAME = "Jordan Q. Client";
const DOB = "1961-03-14";
const day = (d: string) => new Date(`${d}T17:00:00Z`);

let pickClient: (rows: { createdAt: Date; name: string | null; dob: string | null }[]) => { name: string; dob: string; jobDate: string; disagree: boolean } | null;
let findPreviousClient: (requestId: string) => Promise<{ success: boolean; match?: unknown; error?: string }>;
let fillClientFromPrevious: (requestId: string) => Promise<{ success: boolean; clientName?: string; clientDob?: string; error?: string }>;
let autofillClientFromWa: (requestId: string) => Promise<number>;
let ClientLookupPrompt: (props: Record<string, unknown>) => React.ReactElement | null;

before(async () => {
  await install();
  ({ pickClient, autofillClientFromWa } = (await import("@/lib/clientLookup")) as never);
  ({ findPreviousClient, fillClientFromPrevious } = (await import("@/app/actions/clientLookup")) as never);
  ({ ClientLookupPrompt } = (await import("@/components/requests/staffing/ClientLookupPrompt")) as never);
});
beforeEach(() => reset());

/** The job being worked on and the earlier jobs: the fake answers every read with the same rows, so each row carries both shapes. */
const rows = (job: { name?: string; dob?: string; wa?: string }, previous: { createdAt: Date; name: string | null; dob: string | null }[]) =>
  previous.map((p, i) => ({ ...p, data: i === 0 ? { intake: { providerOneNumber: job.wa ?? WA, ...(job.dob ? { clientDob: job.dob } : {}) }, details: job.name ? { deafParticipant: job.name } : {} } : {} }));

const audits = () => state.inserted.filter((i) => i.table === "audit_logs").map((i) => (i.values as { details: string }).details);
const logged = () => JSON.stringify([...state.inserted.filter((i) => i.table !== "requests"), ...state.updated.filter((u) => u.table !== "requests")]);

describe("pickClient", () => {
  it("the most recent earlier job that has both a name and a date of birth", () => {
    const match = pickClient([
      { createdAt: day("2026-12-03"), name: NAME, dob: DOB },
      { createdAt: day("2026-12-10"), name: NAME, dob: null },
      { createdAt: day("2026-11-01"), name: "  jordan q.   client ", dob: DOB },
    ]);
    assert.deepEqual(match, { name: NAME, dob: DOB, jobDate: day("2026-12-03").toISOString(), disagree: false }, "case and spacing are the same name");
  });
  it("flags earlier jobs that disagree on the name or the date of birth", () => {
    assert.equal(pickClient([{ createdAt: day("2026-12-03"), name: NAME, dob: DOB }, { createdAt: day("2026-11-01"), name: "Jordan Clientson", dob: DOB }])?.disagree, true);
    assert.equal(pickClient([{ createdAt: day("2026-12-03"), name: NAME, dob: DOB }, { createdAt: day("2026-11-01"), name: NAME, dob: "1961-04-14" }])?.disagree, true);
  });
  it("nothing when no earlier job has both", () => {
    assert.equal(pickClient([{ createdAt: day("2026-12-03"), name: NAME, dob: null }, { createdAt: day("2026-12-01"), name: null, dob: DOB }]), null);
    assert.equal(pickClient([]), null);
  });
});

describe("findPreviousClient and fillClientFromPrevious (staff)", () => {
  it("agency staff only, and nothing is read for anyone else", async () => {
    for (const session of [null, interpreter("11111111-1111-4111-8111-111111111111")]) {
      state.session = session;
      assert.equal((await findPreviousClient(REQ)).success, false);
      assert.equal((await fillClientFromPrevious(REQ)).success, false);
    }
    assert.deepEqual(state.ops, []);
  });

  it("the match for the job's own saved WA # (the browser never sends one)", async () => {
    state.session = agency();
    state.rows = { requests: rows({}, [{ createdAt: day("2026-12-03"), name: NAME, dob: DOB }]) };
    assert.deepEqual(await findPreviousClient(REQ), { success: true, match: { name: NAME, dob: DOB, jobDate: day("2026-12-03").toISOString(), disagree: false } });
  });

  it("a job with no WA # has nothing to look up", async () => {
    state.session = agency();
    state.rows = { requests: [{ data: { intake: {} } }] };
    assert.deepEqual(await findPreviousClient(REQ), { success: true, match: null });
  });

  it("Fill writes both fields, and the audit and activity never hold the name, the date or the WA #", async () => {
    state.session = agency();
    state.rows = { requests: rows({ name: "Old Name" }, [{ createdAt: day("2026-12-03"), name: NAME, dob: DOB }]) };
    assert.deepEqual(await fillClientFromPrevious(REQ), { success: true, clientName: NAME, clientDob: DOB });
    assert.equal(state.updated.filter((u) => u.table === "requests").length, 1);
    assert.deepEqual(audits(), [`requestId=${REQ}; fields=2; source=staff`]);
    for (const secret of [NAME, DOB, WA, "Jordan"]) assert.ok(!logged().includes(secret), secret);
  });
});

describe("autofillClientFromWa (intake)", () => {
  it("fills only the empty fields", async () => {
    state.rows = { requests: rows({ name: "Name From Form" }, [{ createdAt: day("2026-12-03"), name: NAME, dob: DOB }]) };
    assert.equal(await autofillClientFromWa(REQ), 1);
    const { params } = await renderWhere((state.updated.find((u) => u.table === "requests")?.set as { data: unknown }).data);
    assert.ok(params.includes(DOB) && !params.includes(NAME), "the date of birth only; the form's name stays");
    assert.deepEqual(audits(), [`requestId=${REQ}; fields=1; source=intake`]);
  });
  it("fills nothing when earlier jobs disagree, when both are already there, or when there is no WA # or no match", async () => {
    const cases = [
      rows({}, [{ createdAt: day("2026-12-03"), name: NAME, dob: DOB }, { createdAt: day("2026-11-01"), name: "Someone Else", dob: DOB }]),
      rows({ name: NAME, dob: DOB }, [{ createdAt: day("2026-12-03"), name: "Other", dob: "1970-01-01" }]),
      [{ data: { intake: {} }, createdAt: day("2026-12-03"), name: NAME, dob: DOB }],
      rows({}, [{ createdAt: day("2026-12-03"), name: NAME, dob: null }]),
    ];
    for (const requests of cases) {
      reset();
      state.rows = { requests };
      assert.equal(await autofillClientFromWa(REQ), 0);
      assert.ok(!state.updated.some((u) => u.table === "requests"));
    }
  });
  it("never throws (a failed read leaves the new job as it is)", async () => {
    state.failAlways.add("requests");
    assert.equal(await autofillClientFromWa(REQ), 0);
  });
  it("runs right after the email creates a job", () => {
    const source = readFileSync("src/lib/odhhIntakeProcess.ts", "utf8");
    assert.ok(source.indexOf("autofillClientFromWa(inserted.id)") > source.indexOf('message: "Request created"'));
  });
});

describe("ClientLookupPrompt", () => {
  const html = (props: Record<string, unknown>) => renderToStaticMarkup(React.createElement(ClientLookupPrompt, { requestId: REQ, onFilled: () => undefined, ...props }));
  const match = { name: NAME, dob: DOB, jobDate: "2026-12-03T17:00:00.000Z", disagree: false };
  it("offers the earlier job's name and date of birth behind a button", () => {
    const text = html({ match, clientName: "", clientDob: "" }).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    assert.ok(text.includes("Same WA # as a job on Dec 3") && text.includes(NAME) && text.includes("03/14/1961"), text);
    assert.ok(text.includes("Fill name and DOB"));
  });
  it("warns when earlier jobs disagree", () => {
    assert.match(html({ match: { ...match, disagree: true }, clientName: "", clientDob: "" }), /Earlier jobs with this WA # show a different name or date of birth/);
  });
  it("nothing when there is no match or the job already shows the same client", () => {
    assert.equal(html({ match: null, clientName: "", clientDob: "" }), "");
    assert.equal(html({ match, clientName: NAME, clientDob: DOB }), "");
  });
});
