import { before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { agency, install, interpreter, renderWhere, reset, state } from "../availability/harness";
import { CUSTOM_JOIN_CODE_TTL_DAYS, checkCustomJoinCode, hashJoinCode, normalizeJoinCode } from "@/lib/joinCodes";
import { planSeed } from "@/lib/joinCodeSeed";

(globalThis as { React?: typeof React }).React = React;

/** A code the agency chooses (for example ASLPRO-JOIN), beside the random ones: the same typing rules everywhere, and a floor on strength. */

type Fn<A extends unknown[], R> = (...args: A) => Promise<R>;
type Made = { success: boolean; error?: string; code?: string; hint?: string; expiresAt?: string };
let create: Fn<[string?], Made>;
let connect: Fn<[string], { success: boolean; error?: string }>;

before(async () => {
  await install();
  const { db } = await import("@/db");
  (db as unknown as { transaction: (fn: (tx: unknown) => Promise<unknown>) => Promise<unknown> }).transaction = async (fn) => fn(db);
  create = ((await import("@/app/actions/joinCodes")) as unknown as { createJoinCode: typeof create }).createJoinCode;
  connect = ((await import("@/app/actions/agencyConnections")) as unknown as { requestAgencyConnection: typeof connect }).requestAgencyConnection;
});
beforeEach(reset);

const ME = "3d553a0e-d765-42b3-a89a-9ff24274f534";
const CODES = "agency_join_codes";
const inserted = (table: string) => state.inserted.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);
const audits = () => inserted("audit_logs") as { action: string; details: string }[];
const error = (raw: unknown) => {
  const result = checkCustomJoinCode(raw);
  return result.ok ? null : result.error;
};
const read = (...parts: string[]): string => readFileSync(join(process.cwd(), ...parts), "utf8").replace(/\r\n/g, "\n");

describe("typing a code", () => {
  it("ignores capitals, spaces and hyphens, so the typed and stored forms always meet", () => {
    for (const typed of ["ASLPRO-JOIN", "aslpro-join", "  aslpro join ", "AslPro--Join", "aslprojoin"]) assert.equal(normalizeJoinCode(typed), "ASLPROJOIN", typed);
    const made = checkCustomJoinCode("  aslpro join ");
    assert.ok(made.ok);
    assert.equal(made.ok && made.normalized, "ASLPROJOIN");
    assert.equal(made.ok && made.display, "ASLPRO-JOIN");
    assert.equal(normalizeJoinCode(made.ok ? made.display : ""), "ASLPROJOIN", "what staff are shown is what interpreters can type");
  });
  it("accepts 8 to 32 letters or numbers, and nothing else", () => {
    assert.equal(normalizeJoinCode("ABCDEFGH"), "ABCDEFGH");
    assert.equal(normalizeJoinCode("A".repeat(32)), "A".repeat(32));
    for (const bad of ["ABCDEFG", "A-B-C-D-E-F-G", "A".repeat(33), "ASLPRO_JOIN", "ASLPRO.JOIN", "ASLPRO–JOIN", "ÁSLPROJOIN", "", "   ", null, 42, "x".repeat(200)]) {
      assert.equal(normalizeJoinCode(bad), null, String(bad));
    }
  });
});

describe("choosing a code", () => {
  it("accepts a branded code that does not name a year", () => {
    for (const code of ["ASLPRO-JOIN", "aslpro join", "Seattle-Terps-Welcome", "ASL2-Pro-Join"]) assert.equal(error(code), null, code);
  });
  it("needs 8 letters or numbers; hyphens and spaces do not count", () => {
    assert.equal(error("ASLPRO"), "Use at least 8 letters or numbers.");
    assert.equal(error("A-S-L-P-R-O-J"), "Use at least 8 letters or numbers.");
    assert.equal(error("Seattle-Terps-Welcome-To-The-Agency-Portal"), "Use 32 letters or numbers at most.");
  });
  it("uses letters, numbers, spaces and hyphens only", () => {
    for (const bad of ["ASLPRO_JOIN", "ASLPRO!JOIN", "ASLPRO JOIN?", "ASLPRO–JOIN"]) assert.equal(error(bad), "Use letters, numbers and hyphens only.", bad);
  });
  it("needs something to enter", () => {
    for (const bad of ["", "  ", null, undefined, 5]) assert.equal(error(bad), "Enter the code you want to use.", String(bad));
  });
  it("refuses retired and easy codes", () => {
    for (const bad of ["north123", "NORTH-123", "password", "Password1", "12345678", "87654321", "123-456-789", "20262026", "ABCDEFGH", "AAAAAAAA", "ABABABAB", "qwertyui", "my-password-2027", "NORTH1234", "letmein-please"]) {
      assert.equal(error(bad), "Choose a code that is harder to guess.", bad);
    }
  });
});

describe("staff making their own code", () => {
  it("stores only its hash and ending, with a longer life, revoking the old code first", async () => {
    state.session = agency();
    const made = await create("aslpro-join");
    assert.ok(made.success);
    assert.deepEqual([made.code, made.hint], ["ASLPRO-JOIN", "JOIN"]);
    const row = inserted(CODES)[0];
    assert.equal(row.codeHash, hashJoinCode("ASLPROJOIN"));
    assert.equal(row.codeHint, "JOIN");
    assert.equal(row.agencyId, "agency-1");
    assert.ok(!JSON.stringify(state.inserted).includes("ASLPRO"), "the code itself is never stored");
    const days = (new Date(made.expiresAt ?? "").getTime() - Date.now()) / 86_400_000;
    assert.ok(CUSTOM_JOIN_CODE_TTL_DAYS === 365 && days > 364.9 && days <= 365, String(days));
    assert.ok(state.ops.indexOf(`update:${CODES}`) < state.ops.indexOf(`insert:${CODES}`));
  });
  it("can use the same code again (a renewal, or turning it back on) because a revoked row is reused", async () => {
    state.session = agency();
    assert.match(read("src", "lib", "joinCodeStore.ts"), /onConflictDoUpdate\(\{[\s\S]*target: agencyJoinCodes\.codeHash[\s\S]*revokedAt: null/);
    assert.ok((await create("ASLPRO-JOIN")).success);
  });
  it("audits that it was chosen, never the code", async () => {
    state.session = agency();
    await create("ASLPRO-JOIN");
    assert.deepEqual(audits().map((a) => [a.action, a.details]), [["join_code_created", "agencyId=agency-1; kind=custom"]]);
    reset();
    state.session = agency();
    await create();
    assert.deepEqual(audits().map((a) => a.details), ["agencyId=agency-1; kind=random"]);
  });
  it("refuses a weak code before anything is written, and keeps the random choice working", async () => {
    state.session = agency();
    for (const [typed, message] of [["north123", "Choose a code that is harder to guess."], ["short", "Use at least 8 letters or numbers."]] as const) {
      assert.deepEqual(await create(typed), { success: false, error: message });
    }
    assert.ok(!state.ops.some((op) => /^(insert|update):/.test(op)));
    const random = await create();
    assert.ok(random.success && /^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/.test(random.code ?? ""));
    assert.ok((new Date(random.expiresAt ?? "").getTime() - Date.now()) / 86_400_000 < 180.1, "a random code still lasts 180 days");
  });
  it("is for agency staff only", async () => {
    for (const session of [null, interpreter(ME)]) {
      reset();
      state.session = session;
      assert.equal((await create("ASLPRO-JOIN")).success, false);
      assert.deepEqual(state.ops, []);
    }
  });
});

describe("an interpreter typing it", () => {
  const joins = async (typed: string) => {
    reset();
    state.session = interpreter(ME);
    state.rows[CODES] = [{ agencyId: "agency-1" }];
    const result = await connect(typed);
    const sent = state.wheres.find((w) => w.table === CODES);
    return { result, params: sent ? (await renderWhere(sent.condition)).params : [] };
  };
  it("finds the same code however it is typed", async () => {
    for (const typed of ["ASLPRO-JOIN", "aslpro-join", " aslpro join", "AslProJoin"]) {
      const { result, params } = await joins(typed);
      assert.deepEqual(result, { success: true }, typed);
      assert.ok(params.includes(hashJoinCode("ASLPROJOIN")), typed);
    }
  });
});

describe("pre-seeding the code at cutover", () => {
  const HASH = hashJoinCode("ASLPROJOIN");
  const now = new Date("2027-01-10T00:00:00Z");
  const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000);

  it("adds it when there is no active code", () => assert.equal(planSeed(null, HASH, now, false), "insert"));
  it("changes nothing when the same code is active with time left", () => assert.equal(planSeed({ codeHash: HASH, expiresAt: inDays(200) }, HASH, now, false), "keep"));
  it("renews the same code in its last 30 days, or after it has run out", () => {
    for (const days of [29, 1, -5]) assert.equal(planSeed({ codeHash: HASH, expiresAt: inDays(days) }, HASH, now, false), "renew", String(days));
  });
  it("never replaces a different active code unless told to", () => {
    const other = { codeHash: "b".repeat(64), expiresAt: inDays(100) };
    assert.equal(planSeed(other, HASH, now, false), "refuse");
    assert.equal(planSeed(other, HASH, now, true), "replace");
  });
  it("is a script that names its database, writes nothing unless told to, and checks the code like the app", () => {
    const script = read("scripts", "seed-join-code.ts");
    for (const part of ["checkCustomJoinCode(", "planSeed(", '"--yes"', '"--replace"', "current_database()", "to_regclass(", "pg_advisory_xact_lock", "ON CONFLICT (code_hash)", "kind=custom; seeded"]) assert.ok(script.includes(part), part);
    assert.ok(!script.includes('from "@/db"'), "it never uses the app's own connection, which follows .env");
    assert.ok(script.split("\n").length < 300);
  });
});

describe("the screens", () => {
  it("the entry box says what to enter, and no longer shows a random-code pattern", () => {
    const page = read("src", "app", "(interpreter)", "agencies", "page.tsx");
    assert.ok(page.includes('placeholder="Enter your join code"') && !page.includes("XXXX-XXXX-XXXX"));
  });
  it("the staff card offers a code of their own, with its rules", () => {
    const card = read("src", "components", "interpreters", "JoinCodeCard.tsx");
    for (const part of ["Or choose your own code", "Use this code", "At least 8 letters or numbers", "Capital letters, spaces and hyphens do not matter", "createJoinCode(custom)"]) assert.ok(card.includes(part), part);
    // In a stacked layout flex-1 would collapse the field's height (seen at 390 px): it only grows beside the button.
    assert.match(card, /id="join-code-own"[\s\S]*?className="h-11 w-full [^"]*sm:h-10 sm:flex-1"/);
    assert.ok(card.split("\n").length < 300);
    assert.ok(!card.includes("—"));
  });
  it("renders the card without a custom field until the status is known", async () => {
    const { JoinCodeCard } = await import("@/components/interpreters/JoinCodeCard");
    const html = renderToStaticMarkup(React.createElement(JoinCodeCard));
    assert.ok(html.includes("Join code") && !html.includes("Use this code"));
  });
});
