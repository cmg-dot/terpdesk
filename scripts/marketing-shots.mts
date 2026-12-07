import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import postgres from "postgres";
import { SHOTS_AGENCY_NAME } from "./demo/personas";
import { assertConnectedToSeedTarget, seedTargetFromEnv } from "./demo/guard";
import { runCapture } from "./marketing/capture";
import { serverEnvFor } from "./marketing/serverEnv";
import { makeSelfSignedCert, startTlsProxy } from "./marketing/tlsProxy";

/**
 * npm run shots — builds the app against the local screenshot database and saves the landing page's screenshots (public/marketing/shots).
 * Needs SHOTS_DATABASE_URL (terpdesk_shots on this machine), SHOTS_CONFIRM=yes and SHOTS_PASSWORD in the shell, and the database seeded with
 * SEED_PERSONA=shots. The server runs in production mode with a whitelisted environment (serverEnv.ts); it reaches the database through a
 * loopback TLS proxy (tlsProxy.ts) because the app insists on TLS and a local Postgres usually has none.
 */
const PORT = 3917;

async function waitForServer(url: string): Promise<void> {
  for (let i = 0; i < 90; i++) {
    try {
      if ((await fetch(url)).status < 500) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("The capture server did not start.");
}

async function main(): Promise<void> {
  const target = seedTargetFromEnv({ ...process.env, SEED_PERSONA: "shots" });
  const password = process.env.SHOTS_PASSWORD ?? "";
  if (password.length < 10) throw new Error("SHOTS_PASSWORD must be at least 10 characters.");

  const sql = postgres(target.url, { max: 1, ssl: false, onnotice: () => undefined });
  try {
    await assertConnectedToSeedTarget(sql, target);
  } finally {
    await sql.end();
  }

  const dir = mkdtempSync(join(tmpdir(), "shots-run-"));
  const cert = makeSelfSignedCert(dir);
  const real = new URL(target.url);
  const proxy = await startTlsProxy({ listenPort: 0, targetPort: Number(real.port || 5432), keyPem: readFileSync(cert.keyPath), certPem: readFileSync(cert.certPath) });
  real.port = String(proxy.port);
  const env = serverEnvFor({ shotsUrl: real.toString(), authSecret: randomBytes(24).toString("hex"), port: PORT, agencyName: SHOTS_AGENCY_NAME, caCert: readFileSync(cert.certPath, "utf8"), base: process.env }) as NodeJS.ProcessEnv;
  const next = join(process.cwd(), "node_modules", "next", "dist", "bin", "next");

  let server: ReturnType<typeof spawn> | null = null;
  try {
    console.log("Building the app against the shots database...");
    execFileSync(process.execPath, [next, "build"], { env, stdio: "inherit" });
    server = spawn(process.execPath, [next, "start", "-p", String(PORT)], { env, stdio: "inherit" });
    await waitForServer(`http://localhost:${PORT}/login/agency`);
    await runCapture({ baseUrl: `http://localhost:${PORT}`, password, outDir: join(process.cwd(), "public", "marketing", "shots"), contactDir: join(process.cwd(), ".shots-contact") });
  } finally {
    server?.kill();
    await proxy.close();
  }
}

main().catch((err: unknown) => {
  // Never print a connection string: it holds the database password.
  console.error(`Screenshots failed: ${(err instanceof Error ? err.message : String(err)).replace(/postgres(ql)?:\/\/\S+/g, "<url>")}`);
  process.exitCode = 1;
});
