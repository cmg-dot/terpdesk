import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, reset, state } from "../availability/harness";
import { agreementSha256 } from "@/lib/confidentiality/hash";
import { nextPeriod, periodKeyFor } from "@/lib/confidentiality/rules";

/** Signing and publishing the confidentiality agreement on the server: who may, what is checked, and exactly what is stored. */

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const V1 = "11111111-1111-4111-8111-111111111111";
const V2 = "22222222-2222-4222-8222-222222222222";
const TITLE = "Confidentiality agreement";
const BODY = "I will keep all client information confidential, as HIPAA and the HCA require.";
const HASH = agreementSha256(TITLE, BODY);
const NOW_KEY = periodKeyFor(new Date());
const version = (over: Record<string, unknown> = {}) => ({
  id: V1, agencyId: "agency-1", title: TITLE, body: BODY, textSha256: HASH, effect: "next_cycle", effectivePeriod: "2020-H1",
  publishedAt: new Date("2020-01-02T00:00:00Z"), publishedByName: "Staff", ...over,
});
const sign = (over: Record<string, unknown> = {}) => ({ versionId: V1, textSha256: HASH, typedName: "  Morgan Vale  ", agreed: true as const, ...over });
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);

type Actions = typeof import("@/app/actions/confidentiality");
let actions: Actions;

before(async () => {
  mock.module("next/headers", { namedExports: { headers: () => new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1", "user-agent": "TestBrowser/1.0" }) } });
  await install();
  actions = await import("@/app/actions/confidentiality");
});
beforeEach(() => {
  reset();
  state.session = interpreter(ME);
  state.rows.confidentiality_form_versions = [version()];
  state.rows.agency_interpreters = [{ interpreterId: ME, createdAt: new Date("2020-01-01T00:00:00Z") }];
  state.rows.interpreters = [{ id: ME, name: "Morgan Vale", userId: "login-1" }];
  state.rows.users = [{ id: "staff-1" }];
});

describe("signConfidentiality", () => {
  it("only a signed-in interpreter", async () => {
    state.session = agency();
    assert.equal((await actions.signConfidentiality(sign())).success, false);
    assert.deepEqual(inserted("confidentiality_form_signatures"), []);
  });
  it("needs I agree and a full name", async () => {
    assert.equal((await actions.signConfidentiality(sign({ agreed: false as never }))).success, false);
    assert.equal((await actions.signConfidentiality(sign({ typedName: "M" }))).success, false);
    assert.deepEqual(inserted("confidentiality_form_signatures"), []);
  });
  it("a text that is no longer in force, or a different text, is refused and nothing is written", async () => {
    state.rows.confidentiality_form_versions = [version({ id: V2, effect: "immediate", effectivePeriod: NOW_KEY, publishedAt: new Date() }), version()];
    const stale = await actions.signConfidentiality(sign());
    assert.equal(stale.success, false);
    assert.match(stale.success ? "" : stale.error, /changed/);
    state.rows.confidentiality_form_versions = [version()];
    assert.equal((await actions.signConfidentiality(sign({ textSha256: "b".repeat(64) }))).success, false);
    assert.deepEqual(inserted("confidentiality_form_signatures"), []);
  });
  it("someone not on the roster can't sign", async () => {
    state.rows.agency_interpreters = [];
    assert.equal((await actions.signConfidentiality(sign())).success, false);
    assert.deepEqual(inserted("confidentiality_form_signatures"), []);
  });
  it("stores exactly the signature, and tells staff", async () => {
    const result = await actions.signConfidentiality(sign());
    assert.equal(result.success, true, JSON.stringify(result));
    const [row] = inserted("confidentiality_form_signatures");
    assert.deepEqual(
      { ...row },
      { agencyId: "agency-1", interpreterId: ME, formVersionId: V1, periodKey: NOW_KEY, textSha256: HASH, typedName: "Morgan Vale", ipAddress: "203.0.113.9", userAgent: "TestBrowser/1.0" },
    );
    const notices = inserted("notifications").flat() as Record<string, unknown>[];
    assert.ok(notices.some((n) => String(n.title).includes("Confidentiality agreement signed") && String(n.message).includes("Morgan Vale")), JSON.stringify(notices));
    assert.ok(inserted("audit_logs").some((a) => a.action === "confidentiality_signed"));
  });
});

describe("publishConfidentialityForm", () => {
  const input = { title: "New agreement", body: "An updated text that every interpreter on the roster signs.", effect: "next_cycle" as const };
  it("only staff", async () => {
    assert.equal((await actions.publishConfidentialityForm(input)).success, false);
    assert.deepEqual(inserted("confidentiality_form_versions"), []);
  });
  it("the first text applies now; a later next-cycle one at the next period; an immediate one now", async () => {
    state.session = agency();
    state.rows.confidentiality_form_versions = [];
    await actions.publishConfidentialityForm(input);
    state.rows.confidentiality_form_versions = [version()];
    await actions.publishConfidentialityForm(input);
    await actions.publishConfidentialityForm({ ...input, effect: "immediate" });
    const rows = inserted("confidentiality_form_versions");
    assert.equal(rows.length, 3);
    assert.equal(rows[0].effectivePeriod, NOW_KEY);
    assert.notEqual(rows[1].effectivePeriod, NOW_KEY);
    assert.equal(rows[2].effectivePeriod, NOW_KEY);
    assert.equal(rows[0].textSha256, agreementSha256(input.title, input.body));
    assert.ok(inserted("audit_logs").some((a) => a.action === "confidentiality_published"));
  });
  it("refuses a body too short to be an agreement", async () => {
    state.session = agency();
    assert.equal((await actions.publishConfidentialityForm({ ...input, body: "short" })).success, false);
  });
});

describe("getConfidentialityAdmin: what is next (review fix)", () => {
  const next = nextPeriod(NOW_KEY);
  const later = version({ id: V2, title: "Waiting text", effectivePeriod: next, publishedAt: new Date(Date.now() - 10 * 86_400_000) });
  it("a next-cycle text waiting for the next period is shown as next", async () => {
    state.session = agency();
    state.rows.confidentiality_form_versions = [later, version()];
    const admin = await actions.getConfidentialityAdmin();
    assert.equal(admin.upcoming?.title, "Waiting text");
  });
  it("a newer immediate text replaces it, so nothing is shown as next", async () => {
    state.session = agency();
    const now = version({ id: "33333333-3333-4333-8333-333333333333", title: "Immediate text", effect: "immediate", effectivePeriod: NOW_KEY, publishedAt: new Date() });
    state.rows.confidentiality_form_versions = [now, later, version()];
    const admin = await actions.getConfidentialityAdmin();
    assert.equal(admin.current?.title, "Immediate text");
    assert.equal(admin.upcoming, null);
  });
});

describe("without migration 0024", () => {
  it("reads say not set up, without throwing", async () => {
    state.errors.confidentiality_form_versions = Object.assign(new Error('relation "confidentiality_form_versions" does not exist'), { code: "42P01" });
    const mine = await actions.getMyConfidentiality();
    assert.equal(mine.setUp, false);
    assert.equal(mine.status, null);
    state.session = agency();
    assert.equal((await actions.getConfidentialityAdmin()).setUp, false);
  });
});
