// Migrations 0014 to 0020, one database at a time. The database name is always typed; connection details come from the repo's .env.
//   npx tsx scripts/cutover-0014-0020.mjs preflight  <database>          read only
//   npx tsx scripts/cutover-0014-0020.mjs apply      <database> --yes    writes: each file in its own transaction, stops at the first failure
//   npx tsx scripts/cutover-0014-0020.mjs verify     <database>          read only: a shape fingerprint per new table (compare two databases)
//   npx tsx scripts/cutover-0014-0020.mjs signup-off <database> --yes    writes: renames interpreter_signups, so sign-up says "not available"
//   npx tsx scripts/cutover-0014-0020.mjs signup-on  <database> --yes    writes: renames it back
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";

const inRepo = (path) => new URL(`../${path}`, import.meta.url);
const FILES = ["0014_personal_jobs", "0015_glossary", "0016_calendar_feed", "0017_ceu_tracker", "0018_expenses", "0019_signup", "0020_availability_share_links"];
const NEW = ["interpreter_personal_jobs", "interpreter_glossary_terms", "interpreter_calendar_feeds", "renewal_cycles", "ceu_entries",
  "interpreter_expenses", "interpreter_signups", "agency_join_codes", "user_terms_acceptances", "availability_share_links"];
const NEEDED = ["users", "interpreters", "requests", "offers", "agency_interpreters", "audit_logs", "credentials", "user_mfa_devices", "user_security"];

const [mode, database, confirm] = process.argv.slice(2);
const writes = ["apply", "signup-off", "signup-on"].includes(mode);
if (!database || (!writes && !["preflight", "verify"].includes(mode)) || (writes && confirm !== "--yes")) {
  console.error("usage: preflight|verify <database>   or   apply|signup-off|signup-on <database> --yes");
  process.exit(2);
}

const need = createRequire(import.meta.url);
const postgres = need("postgres");
const { databaseSslOptions } = await import("../src/db/ssl.ts");
const url = new URL(need("dotenv").parse(readFileSync(inRepo(".env"))).DATABASE_URL.trim().replace(/^["']|["']$/g, ""));
url.pathname = `/${database}`;
const sql = postgres(url.href, { prepare: false, ssl: databaseSslOptions(), max: 1, onnotice: () => {} });

const present = async (db, table) => (await db`select to_regclass(${`public.${table}`}) is not null as there`)[0].there;

const fingerprint = async (db, table) => {
  const columns = await db`select column_name, data_type, character_maximum_length, numeric_precision, numeric_scale, is_nullable, column_default
    from information_schema.columns where table_schema = 'public' and table_name = ${table} order by ordinal_position`;
  const constraints = await db`select pg_get_constraintdef(oid) as def from pg_constraint where conrelid = to_regclass(${`public.${table}`}) order by 1`;
  const indexes = await db`select indexdef from pg_indexes where schemaname = 'public' and tablename = ${table} order by 1`;
  const hash = createHash("sha256").update(JSON.stringify([columns, constraints, indexes])).digest("hex").slice(0, 12);
  return `${hash}  columns=${columns.length} constraints=${constraints.length} indexes=${indexes.length}`;
};

try {
  const [here] = await sql`select current_database() as db, current_setting('server_version') as version`;
  if (here.db !== database) throw new Error(`connected to ${here.db}, expected ${database}`);
  console.log(`server=${url.hostname.split(".")[0]}  database=${here.db}  postgres=${here.version}  mode=${mode}`);

  if (mode === "preflight") {
    await sql.begin("read only", async (tx) => {
      for (const t of NEEDED) console.log(`required  ${t}: ${(await present(tx, t)) ? "present" : "MISSING"}`);
      for (const t of NEW) console.log(`new       ${t}: ${(await present(tx, t)) ? "ALREADY THERE" : "absent"}`);
      const [n] = await tx`select
        (select count(*) from interpreters) as interpreters,
        (select count(*) from agency_interpreters where status = 'approved') as approved_roster,
        (select count(*) from (select lower(trim(email)) from interpreters group by 1 having count(*) > 1) d) as duplicate_profile_emails,
        (select count(*) from (select lower(trim(email)) from users group by 1 having count(*) > 1) d) as duplicate_login_emails`;
      console.log(`counts    ${JSON.stringify(n)}`);
    });
  } else if (mode === "apply") {
    for (const name of FILES) {
      const text = readFileSync(inRepo(`src/db/migrations/manual/${name}.sql`), "utf8");
      await sql.begin(async (tx) => {
        // Give up rather than queue behind a long transaction while holding up everyone else.
        await tx`select set_config('lock_timeout', '5s', true)`;
        await tx.unsafe(text);
      });
      console.log(`applied   ${name}`);
    }
  } else if (mode === "verify") {
    await sql.begin("read only", async (tx) => {
      for (const t of NEW) console.log(`${t.padEnd(28)} ${(await present(tx, t)) ? await fingerprint(tx, t) : "MISSING"}`);
    });
  } else {
    const [from, to] = mode === "signup-off" ? ["interpreter_signups", "interpreter_signups_off"] : ["interpreter_signups_off", "interpreter_signups"];
    await sql.unsafe(`alter table public.${from} rename to ${to}`);
    console.log(`renamed   ${from} to ${to}`);
  }
} catch (err) {
  // Code and message only: a Postgres "detail" line can quote row values.
  console.error(`FAILED${err.code ? ` [${err.code}]` : ""}: ${err.message}`);
  process.exitCode = 1;
} finally {
  await sql.end();
}
