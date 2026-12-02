// One manual migration file, one database at a time. The database name is always typed; connection details come from the repo's .env.
//   npx tsx scripts/apply-migration.mjs <file-stem> <database>          read only: says whether the file's tables exist
//   npx tsx scripts/apply-migration.mjs <file-stem> <database> --yes    writes: the one file, in one transaction
// Example: npx tsx scripts/apply-migration.mjs 0021_interpreter_subscriptions terpdesk_demo --yes
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const inRepo = (path) => new URL(`../${path}`, import.meta.url);
const [stem, database, confirm] = process.argv.slice(2);
if (!stem || !database || !/^\d{4}_[a-z0-9_]+$/.test(stem) || (confirm !== undefined && confirm !== "--yes")) {
  console.error("usage: <file-stem> <database> [--yes]   (without --yes nothing is written)");
  process.exit(2);
}

const need = createRequire(import.meta.url);
const postgres = need("postgres");
const { databaseSslOptions } = await import("../src/db/ssl.ts");
const text = readFileSync(inRepo(`src/db/migrations/manual/${stem}.sql`), "utf8");
const tables = Array.from(text.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g), (m) => m[1]);
const url = new URL(need("dotenv").parse(readFileSync(inRepo(".env"))).DATABASE_URL.trim().replace(/^["']|["']$/g, ""));
url.pathname = `/${database}`;
const sql = postgres(url.href, { prepare: false, ssl: databaseSslOptions(), max: 1, onnotice: () => {} });
const present = async (db, table) => (await db`select to_regclass(${`public.${table}`}) is not null as there`)[0].there;

try {
  const [here] = await sql`select current_database() as db`;
  if (here.db !== database) throw new Error(`connected to ${here.db}, expected ${database}`);
  console.log(`server=${url.hostname.split(".")[0]}  database=${here.db}  file=${stem}  mode=${confirm === "--yes" ? "apply" : "report"}`);
  if (confirm === "--yes") {
    await sql.begin(async (tx) => {
      // Give up rather than queue behind a long transaction while holding up everyone else.
      await tx`select set_config('lock_timeout', '5s', true)`;
      await tx.unsafe(text);
    });
    console.log(`applied   ${stem}`);
  }
  await sql.begin("read only", async (tx) => {
    for (const t of tables) console.log(`${t.padEnd(28)} ${(await present(tx, t)) ? "present" : "absent"}`);
  });
} catch (err) {
  console.error(`FAILED: ${err instanceof Error ? err.message : String(err)}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
