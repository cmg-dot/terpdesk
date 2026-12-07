import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serverEnvFor } from "../../scripts/marketing/serverEnv";

/**
 * Next loads the repo's .env into any process it starts in that folder, filling every key the process does not already have. The capture
 * server's whitelist is only a whitelist if Next is told the environment is already loaded (__NEXT_PROCESSED_ENV).
 */

const SENTINELS = "AWS_S3_BUCKET_NAME=prod-bucket\nAWS_SECRET_ACCESS_KEY=prod-secret\nNEXT_PUBLIC_BILLING_ENABLED=true\nNEXT_PUBLIC_DEMO_MODE=true\nCRON_SECRET=prod-cron\n";

function loaded(envFile: string): Record<string, string | undefined> {
  const dir = mkdtempSync(join(tmpdir(), "shots-env-"));
  writeFileSync(join(dir, ".env"), envFile);
  const base = serverEnvFor({ shotsUrl: "postgresql://u:pw@localhost:5433/terpdesk_shots", authSecret: "s", port: 3917, agencyName: "A", base: process.env });
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(base)) if (v !== undefined) env[k] = v;
  const code = `const { loadEnvConfig } = require(${JSON.stringify(join(process.cwd(), "node_modules", "@next", "env"))});
    loadEnvConfig(${JSON.stringify(dir)}, false, { info() {}, error() {} });
    console.log(JSON.stringify(process.env));`;
  return JSON.parse(execFileSync(process.execPath, ["-e", code], { env: env as unknown as NodeJS.ProcessEnv, encoding: "utf8" })) as Record<string, string | undefined>;
}

describe("the capture server's environment, after Next has loaded its own .env", () => {
  it("still holds none of the keys a .env file in the repo folder would add", () => {
    const e = loaded(SENTINELS);
    for (const k of ["AWS_S3_BUCKET_NAME", "AWS_SECRET_ACCESS_KEY", "NEXT_PUBLIC_BILLING_ENABLED", "NEXT_PUBLIC_DEMO_MODE", "CRON_SECRET"]) assert.equal(e[k], undefined, k);
  });
  it("keeps the whitelisted values it was given", () => {
    const e = loaded(`${SENTINELS}DATABASE_URL=postgresql://u:prod@remote.example:5432/postgres\n`);
    assert.equal(e.DATABASE_URL, "postgresql://u:pw@localhost:5433/terpdesk_shots");
    assert.equal(e.NEXT_PUBLIC_AGENCY_NAME, "A");
  });
});
