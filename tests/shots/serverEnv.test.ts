import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { serverEnvFor } from "../../scripts/marketing/serverEnv";
import { createShotsDatabase } from "../../scripts/marketing/shotsDb";
import { schemaFilesOnDisk } from "../../scripts/marketing/schemaFiles";

/** The capture server runs on a whitelist of environment variables, so the repo's real database and bucket can never reach it. */

const SHOTS = "postgresql://u:pw@localhost:5432/terpdesk_shots";
const BASE: Record<string, string | undefined> = {
  PATH: "/bin", SystemRoot: "C:\Windows", TEMP: "C:\tmp",
  DATABASE_URL: "postgresql://u:prodsecret@terpdesk-prod.abc.rds.amazonaws.com:5432/postgres",
  AWS_S3_BUCKET_NAME: "prod-bucket", AWS_ACCESS_KEY_ID: "AKIA", NEXT_PUBLIC_DEMO_MODE: "true", NEXT_PUBLIC_BILLING_ENABLED: "true",
  NEXT_PUBLIC_DEMO_URL: "https://demo.example", STRIPE_SECRET_KEY: "sk_live", NEXTAUTH_SECRET: "prod-secret",
};
const env = () => serverEnvFor({ shotsUrl: SHOTS, authSecret: "capture-secret", port: 3917, agencyName: "Evergreen Interpreting", base: BASE });

describe("serverEnvFor", () => {
  it("keeps only the whitelist", () => {
    const e = env();
    for (const k of ["AWS_S3_BUCKET_NAME", "AWS_ACCESS_KEY_ID", "NEXT_PUBLIC_DEMO_MODE", "NEXT_PUBLIC_BILLING_ENABLED", "NEXT_PUBLIC_DEMO_URL", "STRIPE_SECRET_KEY"]) assert.equal(e[k], undefined, k);
    assert.equal(e.DATABASE_URL, SHOTS);
    assert.equal(e.NEXTAUTH_SECRET, "capture-secret");
  });
  it("has no NEXT_PUBLIC_ key but the agency's display name, and nothing from the production database", () => {
    const e = env();
    assert.deepEqual(Object.keys(e).filter((k) => k.startsWith("NEXT_PUBLIC_")), ["NEXT_PUBLIC_AGENCY_NAME"]);
    assert.equal(e.NEXT_PUBLIC_AGENCY_NAME, "Evergreen Interpreting");
    assert.ok(!JSON.stringify(e).includes("prodsecret") && !JSON.stringify(e).includes("prod-bucket"));
  });
  it("sets production mode, the port and the local address", () => {
    const e = env();
    assert.equal(e.NODE_ENV, "production");
    assert.equal(e.PORT, "3917");
    assert.equal(e.NEXTAUTH_URL, "http://localhost:3917");
    assert.equal(e.PATH, "/bin");
  });
  it("passes the proxy certificate through DATABASE_CA_CERT when given one, and not otherwise", () => {
    assert.equal(serverEnvFor({ shotsUrl: SHOTS, authSecret: "x", port: 1, agencyName: "A", base: BASE, caCert: "PEM" }).DATABASE_CA_CERT, "PEM");
    assert.equal(env().DATABASE_CA_CERT, undefined);
  });
  it("refuses a remote shots URL, or one for another database", () => {
    assert.throws(() => serverEnvFor({ shotsUrl: "postgresql://u:pw@db.example:5432/terpdesk_shots", authSecret: "x", port: 1, agencyName: "A", base: BASE }), /this machine|loopback/i);
    assert.throws(() => serverEnvFor({ shotsUrl: "postgresql://u:pw@localhost:5432/terpdesk_demo", authSecret: "x", port: 1, agencyName: "A", base: BASE }), /terpdesk_shots/);
  });
});

describe("createShotsDatabase", () => {
  it("rejects a remote admin URL before connecting, without echoing the password", async () => {
    await assert.rejects(createShotsDatabase("postgresql://postgres:hunter2@db.example:5432/postgres", SHOTS), (e: Error) => /this machine|loopback/i.test(e.message) && !e.message.includes("hunter2"));
  });
  it("rejects a shots URL that is not terpdesk_shots", async () => {
    await assert.rejects(createShotsDatabase("postgresql://u:pw@localhost:5432/postgres", "postgresql://u:pw@localhost:5432/postgres"), /terpdesk_shots/);
  });
  it("builds its tables from every file under src/db that defines tables (a new one is noticed here)", () => {
    assert.deepEqual(schemaFilesOnDisk(), ["availabilityShareSchema", "billingSchema", "calendarFeedSchema", "ceuSchema", "confidentialitySchema", "expenseSchema", "glossarySchema", "invoicingSchema", "personalJobsSchema", "presenceSchema", "schema", "signoffSchema", "signupSchema", "subscriptionSchema"]);
  });
});
