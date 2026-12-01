import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { agency, install, interpreter, renderWhere, reset, state } from "../availability/harness";
import { JOIN_CODE_ALPHABET, generateJoinCode, hashJoinCode, normalizeJoinCode } from "@/lib/joinCodes";

/** Agency join codes: made and checked on the server, kept only as a hash, with wrong tries limited. */

type Fn<A extends unknown[], R> = (...args: A) => Promise<R>;
type Plain = { success: boolean; error?: string };
type Made = Plain & { code?: string; hint?: string; expiresAt?: string };
type Status = { status: string; active?: { hint: string; expiresAt: string } | null };

let connect: Fn<[string], Plain>;
let status: Fn<[], Status>;
let create: Fn<[], Made>;
let turnOff: Fn<[], Plain>;

before(async () => {
  await install();
  const { db } = await import("@/db");
  const fake = db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> };
  fake.transaction = async (fn) => fn(db);
  connect = ((await import("@/app/actions/agencyConnections")) as unknown as { requestAgencyConnection: typeof connect }).requestAgencyConnection;
  const codes = (await import("@/app/actions/joinCodes")) as unknown as { getJoinCodeStatus: typeof status; createJoinCode: typeof create; turnOffJoinCode: typeof turnOff };
  ({ getJoinCodeStatus: status, createJoinCode: create, turnOffJoinCode: turnOff } = codes);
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
const audits = () => inserted("audit_logs") as { action: string; details: string; userId: string }[];

describe("the code itself", () => {
  it("is XXXX-XXXX-XXXX from an alphabet with no look-alike characters", () => {
    assert.equal(/[01ILOU]/.test(JOIN_CODE_ALPHABET), false);
    const shape = new RegExp(`^[${JOIN_CODE_ALPHABET}]{4}-[${JOIN_CODE_ALPHABET}]{4}-[${JOIN_CODE_ALPHABET}]{4}$`);
    const made = Array.from({ length: 1000 }, () => generateJoinCode());
    for (const code of made) assert.match(code, shape);
    assert.equal(new Set(made).size, 1000);
  });
  it("accepts it typed in lower case, spaced or without hyphens", () => {
    for (const typed of ["abcd efgh-jkmn", "ABCDEFGHJKMN", "  abcd-efgh-jkmn  "]) assert.equal(normalizeJoinCode(typed), "ABCDEFGHJKMN", typed);
  });
  it("refuses what cannot be a code: too short or long, odd characters, not text", () => {
    // A code the agency chooses may use any letters and numbers, so look-alike characters are fine; the old browser code simply
    // matches nothing (it is not stored), and can never be created (customJoinCode.test.ts).
    for (const bad of ["ABCDEFG", "A".repeat(33), "ABCDEFGHJKM_", "ABCDEFGH!", "", "   ", null, 42]) assert.equal(normalizeJoinCode(bad), null, String(bad));
    assert.equal(normalizeJoinCode("north123"), "NORTH123");
  });
  it("is hashed as SHA-256", () => {
    assert.equal(hashJoinCode("ABCDEFGHJKMN"), createHash("sha256").update("ABCDEFGHJKMN").digest("hex"));
  });
});

describe("staff", () => {
  it("only agency staff can see, make or turn off a code", async () => {
    for (const session of [null, interpreter(ME)]) {
      reset();
      state.session = session;
      assert.deepEqual(await status(), { status: "error" });
      assert.equal((await create()).success, false);
      assert.equal((await turnOff()).success, false);
      assert.deepEqual(state.ops, []);
    }
  });
  it("making a code revokes the old one, stores only its hash and last four, and returns it once", async () => {
    state.session = agency();
    const made = await create();
    assert.ok(made.success && made.code && made.hint && made.expiresAt);
    const row = inserted(CODES)[0];
    assert.equal(row.codeHash, hashJoinCode(normalizeJoinCode(made.code) ?? ""));
    assert.equal(row.codeHint, made.code?.slice(-4));
    assert.equal(row.agencyId, "agency-1");
    assert.ok(!JSON.stringify(state.inserted).includes(made.code ?? "x") && !JSON.stringify(state.inserted).includes(normalizeJoinCode(made.code) ?? "x"));
    assert.ok(state.ops.indexOf(`update:${CODES}`) < state.ops.indexOf(`insert:${CODES}`), "old codes are revoked first");
    const days = (new Date(made.expiresAt ?? "").getTime() - Date.now()) / 86_400_000;
    assert.ok(days > 179.9 && days <= 180);
    assert.deepEqual(audits().map((a) => a.action), ["join_code_created"]);
  });
  it("shows the active code's ending, never the code", async () => {
    state.session = agency();
    assert.deepEqual(await status(), { status: "ok", active: null });
    state.rows[CODES] = [{ hint: "7QK2", expiresAt: new Date("2027-03-01T00:00:00Z") }];
    assert.deepEqual(await status(), { status: "ok", active: { hint: "7QK2", expiresAt: "2027-03-01T00:00:00.000Z" } });
  });
  it("turning off revokes this agency's codes and audits it", async () => {
    state.session = agency();
    assert.deepEqual(await turnOff(), { success: true });
    assert.ok(state.ops.includes(`update:${CODES}`));
    assert.deepEqual(audits().map((a) => a.action), ["join_code_revoked"]);
  });
  it("says not ready when the table is missing", async () => {
    state.session = agency();
    state.errors[CODES] = pgError("42P01");
    assert.deepEqual(await status(), { status: "not_ready" });
  });
});

describe("an interpreter joining", () => {
  const good = () => {
    state.session = interpreter(ME);
    state.rows[CODES] = [{ agencyId: "agency-1" }];
  };
  it("looks the code up by hash, still current and not revoked, and asks to join as before", async () => {
    good();
    assert.deepEqual(await connect("abcd-efgh-jkmn"), { success: true });
    const sent = state.wheres.find((w) => w.table === CODES);
    assert.ok(sent);
    const { sql, params } = await renderWhere(sent.condition);
    assert.ok(params.includes(hashJoinCode("ABCDEFGHJKMN")));
    assert.match(sql, /"revoked_at" is null/);
    assert.match(sql, /"expires_at" > /);
    assert.deepEqual([inserted(LINKS)[0].status, inserted(LINKS)[0].interpreterId, inserted(LINKS)[0].agencyId], ["pending", ME, "agency-1"]);
    assert.ok(!JSON.stringify(audits()).includes("ABCD"), "the code is not audited");
  });
  it("a wrong, old or malformed code gets one message and is counted", async () => {
    for (const typed of ["ABCD-EFGH-JKMN", "north123", "junk"]) {
      reset();
      state.session = interpreter(ME);
      state.rows[CODES] = [];
      assert.deepEqual(await connect(typed), { success: false, error: INVALID }, typed);
      assert.deepEqual(audits().map((a) => a.action), ["join_code_failed"]);
      assert.ok(!JSON.stringify(audits()).includes(typed));
      assert.equal(inserted(LINKS).length, 0);
    }
  });
  it("after five wrong tries in the window, even a good code waits", async () => {
    good();
    state.counts.audit_logs = 5;
    assert.deepEqual(await connect("ABCD-EFGH-JKMN"), { success: false, error: LOCKED });
    assert.ok(!state.ops.includes(`select:${CODES}`));
    const sent = state.wheres.find((w) => w.table === "audit_logs");
    assert.ok(sent);
    const { sql, params } = await renderWhere(sent.condition);
    assert.ok(sql.includes('"action" = $1 and "audit_logs"."user_id" = $2 and "audit_logs"."created_at" > $3'), sql);
    assert.deepEqual(params.slice(0, 2), ["join_code_failed", "login-1"], "this login's tries only");
    const age = Date.now() - new Date(String(params[2]).replace(" ", "T").replace(/(?<!Z)$/, "Z")).getTime();
    assert.ok(age > 14.9 * 60_000 && age < 15.1 * 60_000, "within the last 15 minutes: " + age);
  });
  it("before 0019, even the old code or junk says unavailable and is not counted against anyone", async () => {
    for (const typed of ["north123", "junk", "ABCD-EFGH-JKMN"]) {
      reset();
      state.session = interpreter(ME);
      state.errors[CODES] = pgError("42P01");
      assert.deepEqual(await connect(typed), { success: false, error: NOT_READY }, typed);
      assert.deepEqual(audits(), [], typed);
    }
  });
  it("keeps today's answers for an existing connection", async () => {
    const answers = { approved: "You are already connected to this agency.", pending: "You already have a pending request for this agency.", rejected: "This agency declined your earlier request. Contact the agency if this is a mistake." };
    for (const [existing, error] of Object.entries(answers)) {
      reset();
      good();
      state.rows[LINKS] = [{ status: existing }];
      assert.deepEqual(await connect("ABCD-EFGH-JKMN"), { success: false, error }, existing);
    }
    reset();
    good();
    state.rows[LINKS] = [{ status: "revoked" }];
    assert.deepEqual(await connect("ABCD-EFGH-JKMN"), { success: true });
    assert.ok(state.ops.includes(`update:${LINKS}`));
  });
  it("says unavailable before 0019, and needs a linked interpreter", async () => {
    good();
    state.errors[CODES] = pgError("42P01");
    assert.deepEqual(await connect("ABCD-EFGH-JKMN"), { success: false, error: NOT_READY });
    reset();
    state.session = agency();
    assert.equal((await connect("ABCD-EFGH-JKMN")).success, false);
    assert.deepEqual(state.ops, []);
  });
});

describe("the old browser code is gone", () => {
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
  it("no source file mentions north123", () => {
    const found = walk(join(process.cwd(), "src")).filter((f) => /\.(ts|tsx)$/.test(f) && readFileSync(f, "utf8").includes("north123"));
    assert.deepEqual(found, []);
  });
  it("the browser holds no join code and compares nothing", () => {
    for (const file of [["src", "context", "GlobalContext.tsx"], ["src", "app", "(interpreter)", "agencies", "page.tsx"]]) {
      const source = readFileSync(join(process.cwd(), ...file), "utf8");
      assert.ok(!source.includes("join_code") && !source.includes("accepts_join_requests"), file.join("/"));
    }
  });
  it("the staff card is on the Join requests tab, and the file stays under 300 lines", () => {
    const page = readFileSync(join(process.cwd(), "src", "app", "(dashboard)", "interpreters", "InterpretersPageClient.tsx"), "utf8");
    assert.ok(page.includes("<JoinCodeCard />"));
    assert.ok(page.split("\n").length <= 300);
  });
});
