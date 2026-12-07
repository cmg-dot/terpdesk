import { execFileSync } from "node:child_process";
import { join } from "node:path";
import postgres from "postgres";
import { SHOTS_DATABASE, isLoopbackHost } from "../demo/guard";

/**
 * Creates the local screenshot database and gives it the app's tables with `drizzle-kit push` from the schema files (the initial migration
 * alone is out of date: production's tables grew by push and by manual migrations that a fresh database does not need). Both URLs must be on
 * this machine; the database is named exactly terpdesk_shots. Safe to re-run: a database that already has its tables is left as it is (the
 * seed empties and refills it).
 */

function local(raw: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${label} is not a valid postgres connection string.`);
  }
  if (!isLoopbackHost(url.hostname)) throw new Error(`Refusing to run: ${label} names "${url.hostname}", which is not on this machine (loopback only).`);
  return url;
}

export async function createShotsDatabase(adminUrl: string, shotsUrl: string): Promise<void> {
  local(adminUrl, "SHOTS_ADMIN_URL");
  const shots = local(shotsUrl, "SHOTS_DATABASE_URL");
  const name = decodeURIComponent(shots.pathname.replace(/^\//, ""));
  if (name !== SHOTS_DATABASE) throw new Error(`Refusing to run: SHOTS_DATABASE_URL names "${name}", expected "${SHOTS_DATABASE}".`);

  const admin = postgres(adminUrl, { max: 1, onnotice: () => undefined });
  try {
    const [exists] = await admin`select 1 as one from pg_database where datname = ${SHOTS_DATABASE}`;
    if (!exists) await admin.unsafe(`create database ${SHOTS_DATABASE}`);
  } finally {
    await admin.end();
  }

  const client = postgres(shotsUrl, { max: 1, onnotice: () => undefined });
  let has: string | null | undefined;
  try {
    const [here] = await client<{ db: string }[]>`select current_database() as db`;
    if (here?.db !== SHOTS_DATABASE) throw new Error(`Refusing to run: connected to "${here?.db}", expected "${SHOTS_DATABASE}".`);
    [{ t: has }] = await client<{ t: string | null }[]>`select to_regclass('public.interpreters')::text as t`;
  } finally {
    await client.end();
  }
  if (has) {
    console.log(`"${SHOTS_DATABASE}" already has its tables; nothing applied.`);
    return;
  }
  // The child gets only what it needs, with the shots URL: nothing else from this shell (the repo's .env holds production's address).
  execFileSync(process.execPath, [join(process.cwd(), "node_modules", "drizzle-kit", "bin.cjs"), "push", "--config", join("scripts", "marketing", "drizzle.shots.config.ts"), "--force"], {
    cwd: process.cwd(),
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, SHOTS_DATABASE_URL: shotsUrl } as unknown as NodeJS.ProcessEnv,
    stdio: "inherit",
  });
  console.log(`created the tables from the schema files in "${SHOTS_DATABASE}"`);
}
