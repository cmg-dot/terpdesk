import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import postgres from "postgres";
import { databaseSslOptions } from "../src/db/ssl";
import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { CUSTOM_JOIN_CODE_TTL_DAYS, checkCustomJoinCode, hashJoinCode } from "@/lib/joinCodes";
import { planSeed } from "@/lib/joinCodeSeed";

/**
 * Puts the agency's chosen join code in place, so nobody has to make one by hand after the cutover. Run it after migration 0019:
 *
 *   npx tsx scripts/seed-join-code.ts <database> <CODE> [--yes] [--replace]
 *
 * The database is always typed, and nothing is written without --yes (without it, the same steps run and are rolled back, so the
 * output is exactly what would happen). Running it again changes nothing, or renews the code in its last 30 days. A different code
 * that staff already made is never replaced unless --replace is given. The code is checked exactly as the app checks one staff
 * choose, and is never printed or stored: only its SHA-256 and last four characters. Connection details come from .env; the
 * database name does not.
 */

class DryRun extends Error {}

const [database, typed] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const apply = process.argv.includes("--yes");
const replace = process.argv.includes("--replace");
if (!database || !typed) {
  console.error("usage: npx tsx scripts/seed-join-code.ts <database> <CODE> [--yes] [--replace]");
  process.exit(2);
}
const chosen = checkCustomJoinCode(typed);
if (!chosen.ok) {
  console.error(`That code cannot be used: ${chosen.error}`);
  process.exit(2);
}
const code = chosen;

async function main(): Promise<void> {
  const url = new URL((parse(readFileSync(new URL("../.env", import.meta.url))).DATABASE_URL ?? "").trim().replace(/^["']|["']$/g, ""));
  url.pathname = `/${database}`;
  const sql = postgres(url.href, { prepare: false, ssl: databaseSslOptions(), max: 1, onnotice: () => {} });
  try {
    const [here] = await sql`select current_database() as db`;
    if (here.db !== database) throw new Error(`connected to ${here.db}, expected ${database}`);
    console.log(`server=${url.hostname.split(".")[0]}  database=${here.db}  agency=${DEFAULT_AGENCY_ID}  mode=${apply ? "apply" : "dry run (nothing is written)"}`);
    const hash = hashJoinCode(code.normalized);
    const hint = code.normalized.slice(-4);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + CUSTOM_JOIN_CODE_TTL_DAYS * 86_400_000);

    let outcome = "";
    try {
      await sql.begin(async (tx) => {
        await tx`select pg_advisory_xact_lock(hashtext(${`join-codes:${DEFAULT_AGENCY_ID}`}))`;
        const [{ there }] = await tx`select to_regclass('public.agency_join_codes') is not null as there`;
        if (!there) throw new Error("agency_join_codes does not exist: apply migration 0019 first");
        const [active] = await tx`select code_hash, expires_at from agency_join_codes where agency_id = ${DEFAULT_AGENCY_ID} and revoked_at is null`;
        const action = planSeed(active ? { codeHash: active.code_hash as string, expiresAt: active.expires_at as Date } : null, hash, now, replace);
        if (action === "keep") outcome = `already in place (ending ${hint}, expires ${(active.expires_at as Date).toISOString().slice(0, 10)}): nothing to change`;
        else if (action === "refuse") throw new Error("a different code is active; nothing was changed. Use --replace to replace it");
        else {
          if (action === "renew") await tx`update agency_join_codes set expires_at = ${expiresAt} where agency_id = ${DEFAULT_AGENCY_ID} and code_hash = ${hash} and revoked_at is null`;
          else {
            if (action === "replace") await tx`update agency_join_codes set revoked_at = now() where agency_id = ${DEFAULT_AGENCY_ID} and revoked_at is null`;
            // A code that was turned off before is switched back on rather than made twice (its hash is unique).
            await tx`
              INSERT INTO agency_join_codes (agency_id, code_hash, code_hint, created_by_user_id, expires_at)
              VALUES (${DEFAULT_AGENCY_ID}, ${hash}, ${hint}, null, ${expiresAt})
              ON CONFLICT (code_hash) DO UPDATE SET agency_id = excluded.agency_id, code_hint = excluded.code_hint, created_by_user_id = null,
                created_at = now(), expires_at = excluded.expires_at, revoked_at = null`;
          }
          await tx`insert into audit_logs (action, details) values ('join_code_created', ${`agencyId=${DEFAULT_AGENCY_ID}; kind=custom; seeded${action === "renew" ? " (renewed)" : ""}`})`;
          outcome = `${action}: code ending ${hint}, expires ${expiresAt.toISOString().slice(0, 10)}`;
        }
        if (!apply) throw new DryRun();
      });
    } catch (err) {
      if (!(err instanceof DryRun)) throw err;
    }
    console.log(outcome);
    if (!apply) console.log("Dry run: nothing was written. Add --yes to apply.");
  } finally {
    await sql.end();
  }
}

main().catch((err: unknown) => {
  // Code and message only: a Postgres "detail" line can quote row values.
  const code = (err as { code?: string } | null)?.code;
  console.error(`FAILED${code ? ` [${code}]` : ""}: ${err instanceof Error ? err.message : "error"}`);
  process.exit(1);
});
