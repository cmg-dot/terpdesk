import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Sql } from "postgres";
import { assertConnectedToSeedTarget, demoTargetFromEnv, isLoopbackHost, seedTargetFromEnv } from "../../scripts/demo/guard";

/** The seed's safety lock: the demo persona keeps its rules, and the shots persona can only ever reach a database on this machine. */

const PROD = "postgresql://u:prodpass@terpdesk-prod.abc.us-east-1.rds.amazonaws.com:5432/postgres";
const shots = (extra: Record<string, string> = {}): Record<string, string | undefined> => ({ SEED_PERSONA: "shots", SHOTS_CONFIRM: "yes", SHOTS_DATABASE_URL: "postgresql://u:pw@localhost:5432/terpdesk_shots", ...extra });

describe("the demo persona", () => {
  const demo = (extra: Record<string, string> = {}): Record<string, string | undefined> => ({ DEMO_CONFIRM: "yes", DEMO_DATABASE_URL: "postgresql://u:pw@db.example:5432/terpdesk_demo", ...extra });
  it("keeps its rules", () => {
    assert.throws(() => demoTargetFromEnv({ ...demo(), DEMO_CONFIRM: "no" }), /DEMO_CONFIRM/);
    assert.throws(() => demoTargetFromEnv(demo({ DEMO_DATABASE_URL: "postgresql://u:pw@db.example:5432/other" })), /expected "terpdesk_demo"/);
    assert.throws(() => demoTargetFromEnv(demo({ DEMO_DATABASE_NAME: "mydb", DEMO_DATABASE_URL: "postgresql://u:pw@db.example:5432/mydb" })), /does not look like a demo/);
    assert.throws(() => demoTargetFromEnv(demo({ DATABASE_URL: "postgresql://u:pw@db.example:5432/terpdesk_demo" })), /production/);
    assert.equal(demoTargetFromEnv(demo()).database, "terpdesk_demo");
  });
  it("is the default persona of seedTargetFromEnv", () => {
    const t = seedTargetFromEnv(demo());
    assert.equal(t.persona, "demo");
    assert.equal(t.database, "terpdesk_demo");
  });
});

describe("the shots persona", () => {
  it("refuses without SHOTS_CONFIRM=yes", () => assert.throws(() => seedTargetFromEnv(shots({ SHOTS_CONFIRM: "maybe" })), /SHOTS_CONFIRM/));
  it("refuses a missing SHOTS_DATABASE_URL", () => assert.throws(() => seedTargetFromEnv(shots({ SHOTS_DATABASE_URL: "" })), /SHOTS_DATABASE_URL/));
  it("refuses a name other than terpdesk_shots", () => {
    for (const name of ["terpdesk_demo", "postgres", "terpdesk_shots2"]) assert.throws(() => seedTargetFromEnv(shots({ SHOTS_DATABASE_URL: `postgresql://u:pw@localhost:5432/${name}` })), /terpdesk_shots/, name);
  });
  it("refuses a remote host, and the message never holds the password", () => {
    const url = "postgresql://u:secretpw@terpdesk-prod.abc.rds.amazonaws.com:5432/terpdesk_shots";
    assert.throws(() => seedTargetFromEnv(shots({ SHOTS_DATABASE_URL: url })), (e: Error) => /this machine|loopback/i.test(e.message) && !e.message.includes("secretpw"));
  });
  it("accepts localhost, 127.0.0.1 and [::1]", () => {
    for (const host of ["localhost", "127.0.0.1", "[::1]"]) {
      const t = seedTargetFromEnv(shots({ SHOTS_DATABASE_URL: `postgresql://u:pw@${host}:5432/terpdesk_shots` }));
      assert.equal(t.persona, "shots");
      assert.equal(t.database, "terpdesk_shots");
    }
  });
  it("refuses when it names the same database as DATABASE_URL", () => assert.throws(() => seedTargetFromEnv(shots({ DATABASE_URL: "postgresql://u:other@localhost:5432/terpdesk_shots" })), /production|DATABASE_URL/));
  it("never reads a DEMO_ variable", () => {
    const t = seedTargetFromEnv(shots({ DEMO_DATABASE_URL: PROD, DEMO_CONFIRM: "yes" }));
    assert.equal(t.host, "localhost");
  });
  it("throws for an unknown persona", () => assert.throws(() => seedTargetFromEnv({ SEED_PERSONA: "other" }), /persona/i));
  it("knows which hosts are loopback", () => {
    for (const h of ["localhost", "127.0.0.1", "::1", "[::1]", "LOCALHOST"]) assert.equal(isLoopbackHost(h), true, h);
    for (const h of ["db.example", "10.0.0.5", "terpdesk-prod.abc.rds.amazonaws.com", ""]) assert.equal(isLoopbackHost(h), false, h);
  });
});

describe("assertConnectedToSeedTarget", () => {
  it("throws when current_database() differs, and passes when it matches", async () => {
    const fake = (db: string) => (async () => [{ db }]) as unknown as Sql;
    const target = seedTargetFromEnv(shots());
    await assert.rejects(assertConnectedToSeedTarget(fake("postgres"), target), /terpdesk_shots/);
    await assertConnectedToSeedTarget(fake("terpdesk_shots"), target);
  });
});
