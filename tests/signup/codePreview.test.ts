import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { agency, install, interpreter, reset, state } from "../availability/harness";

/** Checking a join code before sending: the same lookup and the same wrong-try limit as sending, and it grants nothing. */

type Preview = { success: true; agencyName: string; status: string } | { success: false; error: string };
let preview: (code: string) => Promise<Preview>;
let connect: (code: string) => Promise<{ success: boolean; error?: string }>;

before(async () => {
  await install();
  preview = ((await import("@/app/actions/agencyPreview")) as unknown as { previewAgencyConnection: typeof preview }).previewAgencyConnection;
  connect = ((await import("@/app/actions/agencyConnections")) as unknown as { requestAgencyConnection: typeof connect }).requestAgencyConnection;
});
beforeEach(reset);

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const CODES = "agency_join_codes";
const LINKS = "agency_interpreters";
const INVALID = "That code is not valid. Ask the agency for a current one.";
const LOCKED = "Too many wrong codes. Wait 15 minutes and try again.";
const NOT_READY = "Joining with a code is not available yet. Please check back soon.";
const pgError = (code: string): Error => Object.assign(new Error("pg"), { code });
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);
const audits = () => inserted("audit_logs") as { action: string; details: string }[];
const good = () => {
  state.session = interpreter(ME);
  state.rows[CODES] = [{ agencyId: "agency-1" }];
};

describe("a valid code", () => {
  it("names the agency, says there is no connection yet, and writes nothing", async () => {
    good();
    assert.deepEqual(await preview("ABCD-EFGH-JKMN"), { success: true, agencyName: "ASL Professionals", status: "new" });
    assert.equal(inserted(LINKS).length, 0);
    assert.deepEqual(audits(), []);
    assert.ok(!state.ops.some((op) => op.startsWith("update:")));
  });
  it("reports the interpreter's own status with that agency, and nothing else about it", async () => {
    for (const status of ["pending", "approved", "rejected", "revoked"]) {
      reset();
      good();
      state.rows[LINKS] = [{ status }];
      const result = await preview("ABCD-EFGH-JKMN");
      assert.deepEqual(result, { success: true, agencyName: "ASL Professionals", status }, status);
      assert.ok(!JSON.stringify(result).includes("agency-1"), "no agency id");
    }
  });
  it("accepts lower case, spaces and no hyphens", async () => {
    for (const typed of ["abcd efgh-jkmn", "ABCDEFGHJKMN", "  abcd-efgh-jkmn  "]) {
      reset();
      good();
      assert.equal((await preview(typed)).success, true, typed);
    }
  });
});

describe("a code that is not valid", () => {
  it("gets the one message sending gives, counted as a wrong try, without the code in the record", async () => {
    state.session = interpreter(ME);
    state.rows[CODES] = [];
    assert.deepEqual(await preview("ABCD-EFGH-JKMN"), { success: false, error: INVALID });
    assert.deepEqual(audits().map((a) => a.action), ["join_code_failed"]);
    assert.ok(!JSON.stringify(audits()).includes("ABCD"));
  });
  it("is refused at the lock, even a good code, and writes no further row", async () => {
    good();
    state.counts.audit_logs = 5;
    assert.deepEqual(await preview("ABCD-EFGH-JKMN"), { success: false, error: LOCKED });
    assert.deepEqual(audits(), []);
    assert.ok(!state.ops.includes(`select:${CODES}`));
  });
  it("says unavailable before migration 0019 and counts nothing", async () => {
    good();
    state.errors[CODES] = pgError("42P01");
    assert.deepEqual(await preview("ABCD-EFGH-JKMN"), { success: false, error: NOT_READY });
    assert.deepEqual(audits(), []);
  });
});

describe("who may ask", () => {
  it("a signed-out caller and an agency login are refused before anything is read", async () => {
    for (const session of [null, agency()]) {
      reset();
      state.session = session;
      assert.deepEqual(await preview("ABCD-EFGH-JKMN"), { success: false, error: "Verify your email before connecting with an agency." });
      assert.deepEqual(state.ops, []);
    }
  });
});

describe("the preview is advisory", () => {
  it("a code turned off after the preview is refused at send, and nothing is created", async () => {
    good();
    assert.equal((await preview("ABCD-EFGH-JKMN")).success, true);
    state.rows[CODES] = [];
    assert.deepEqual(await connect("ABCD-EFGH-JKMN"), { success: false, error: INVALID });
    assert.equal(inserted(LINKS).length, 0);
  });
});
