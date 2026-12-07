import { config } from "dotenv";
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Sql } from "postgres";
import * as schema from "@/db/schema";
import { databaseSslOptions } from "@/db/ssl";
import { onsiteKeyPrefix } from "@/lib/onsiteSignoff";
import { removeObjectsQuietly, uploadObject } from "@/lib/s3";
import { DEMO_CLIENTS, clientData, demoInterpreters } from "./demo/fixtures";
import type { ClientKey } from "./demo/fixtures";
import { assertConnectedToSeedTarget, seedTargetFromEnv } from "./demo/guard";
import { demoJobs } from "./demo/jobs";
import { buildPeopleRows } from "./demo/people";
import { buildJobRows } from "./demo/rows";
import { SHOTS_ADMIN, SHOTS_SIGN_IN_KEY, adaptJobsForShots, shotsClients, shotsInterpreters, shotsNow } from "./demo/personas";
import { buildShotsExtras } from "./demo/shotsExtras";
import type { RequestData } from "@/db/schema";
import { ceuEntries, renewalCycles } from "@/db/ceuSchema";
import { interpreterExpenses } from "@/db/expenseSchema";
import { interpreterGlossaryTerms } from "@/db/glossarySchema";
import { interpreterPersonalJobs } from "@/db/personalJobsSchema";

/**
 * Wipes and re-seeds the DEMO database (terpdesk_demo) with a fictional agency: logins, roster, clients and 18 jobs anchored to now.
 * Re-run it any time (the morning of a demo) for a fresh, correctly dated sandbox.
 *
 *   DEMO_CONFIRM=yes DEMO_DATABASE_URL="postgresql://.../terpdesk_demo" npm run seed:demo
 *
 * Safety: see demo/guard.ts. DATABASE_URL (production) is read only to make sure it is NOT the target; nothing here imports the
 * app's database module. The on-site signature pictures go to the bucket in DEMO_S3_BUCKET_NAME (else AWS_S3_BUCKET_NAME), only
 * under onsite-signatures/<demo request id>/; a re-run removes the previous run's pictures, found through the demo rows only.
 *
 * SEED_PERSONA=shots seeds the landing page's screenshot database instead: invented people only (demo/personas.ts), in terpdesk_shots on
 * THIS machine (SHOTS_DATABASE_URL, SHOTS_CONFIRM=yes, SHOTS_PASSWORD; see demo/guard.ts), with no picture uploads.
 *
 * Optional: DEMO_PASSWORD (all three logins), DEMO_AGENCY_EMAIL, DEMO_TERP1_EMAIL, DEMO_TERP2_EMAIL, DEMO_DATABASE_NAME.
 */

const DEFAULTS = {
  password: "DemoTerp2026!",
  agencyEmail: "demo@myterpdesk.com",
  // SES-verified inboxes, so offers and magic links reach the demo team out of the box. Christy McDade / Ralph Silva in
  // demo/fixtures.ts; both have email notifications on.
  terp1: "cmg@createmygraphicsva.com",
  terp2: "ralphchryslersilva65@gmail.com",
} as const;

const env = (key: string, fallback: string): string => process.env[key]?.trim() || fallback;

/** Takes the on-site picture references out of an hours record (the shots database stores no pictures) and stops asking for a sign-off. */
function forgetSignoffs(data: RequestData): void {
  const loose = data as unknown as { onsiteSignatureRequired?: boolean; hoursSubmissions?: Record<string, Record<string, unknown>>; hoursSubmission?: Record<string, unknown> };
  loose.onsiteSignatureRequired = false;
  for (const h of [...Object.values(loose.hoursSubmissions ?? {}), loose.hoursSubmission ?? {}]) delete h.onsiteSignoff;
}

/** The on-site pictures the current demo rows point at, each checked to sit in its own request's folder. */
async function previousSignoffKeys(client: Sql): Promise<string[]> {
  const rows = await client<{ id: string; hours: Record<string, { onsiteSignoff?: { storageKey?: unknown } }> | null }[]>`
    select id, data -> 'hoursSubmissions' as hours from requests where data ? 'hoursSubmissions'`;
  return rows.flatMap((row) =>
    Object.values(row.hours ?? {})
      .map((h) => h?.onsiteSignoff?.storageKey)
      .filter((key): key is string => typeof key === "string" && key.startsWith(onsiteKeyPrefix(row.id))),
  );
}

async function main(): Promise<void> {
  config({ quiet: true });
  const target = seedTargetFromEnv(process.env);
  const shots = target.persona === "shots";
  const password = shots ? (process.env.SHOTS_PASSWORD ?? "") : env("DEMO_PASSWORD", DEFAULTS.password);
  if (password.length < 10) throw new Error(shots ? "SHOTS_PASSWORD must be at least 10 characters." : "DEMO_PASSWORD must be at least 10 characters.");
  const bucketOverride = shots ? undefined : process.env.DEMO_S3_BUCKET_NAME?.trim();
  if (bucketOverride) process.env.AWS_S3_BUCKET_NAME = bucketOverride;
  console.log(shots ? `Target: database "${target.database}" on ${target.host} (shots persona; no pictures are uploaded)` : `Target: database "${target.database}" on ${target.host}; signatures to bucket "${process.env.AWS_S3_BUCKET_NAME ?? "(not set)"}"`);

  const client = postgres(target.url, { prepare: false, ssl: shots ? false : databaseSslOptions(), max: 1, onnotice: () => undefined });
  try {
    await assertConnectedToSeedTarget(client, target);
    const db = drizzle(client, { schema });
    const now = shots ? shotsNow(new Date()) : new Date();

    const passwordHash = await bcrypt.hash(password, 12);
    const people = buildPeopleRows({
      interpreters: shots ? shotsInterpreters() : demoInterpreters({ terp1Email: env("DEMO_TERP1_EMAIL", DEFAULTS.terp1).toLowerCase(), terp2Email: env("DEMO_TERP2_EMAIL", DEFAULTS.terp2).toLowerCase() }),
      admin: shots ? SHOTS_ADMIN : { email: env("DEMO_AGENCY_EMAIL", DEFAULTS.agencyEmail).toLowerCase(), name: "Evergreen Demo Admin" },
      passwordHash,
      now,
    });
    const clientList = shots ? shotsClients() : DEMO_CLIENTS;
    const clients = new Map(clientList.map((c) => [c.key, c]));
    const jobs = buildJobRows(shots ? adaptJobsForShots(demoJobs(now)) : demoJobs(now), {
      interpreter: (key) => {
        const found = people.byKey.get(key);
        if (!found) throw new Error(`Unknown demo interpreter ${key}`);
        return found;
      },
      client: (key: ClientKey) => {
        const found = clients.get(key);
        if (!found) throw new Error(`Unknown demo client ${key}`);
        return found;
      },
      adminName: shots ? SHOTS_ADMIN.name : "Evergreen Demo Admin",
    }, now);
    if (shots) {
      // No picture is uploaded for the shots database, so no hours record points at one and no on-site sign-off is asked for.
      jobs.uploads.length = 0;
      for (const r of jobs.requests) forgetSignoffs(r.data as RequestData);
    }
    const signedIn = people.byKey.get(SHOTS_SIGN_IN_KEY);
    const extras = shots && signedIn ? buildShotsExtras({ now, realNow: new Date(), interpreterId: signedIn.id, clientNames: clientList.map((c) => c.name) }) : null;

    const oldKeys = shots ? [] : await previousSignoffKeys(client);
    const uploaded: string[] = [];
    try {
      for (const file of jobs.uploads) {
        await uploadObject(file.key, file.bytes, "image/png");
        uploaded.push(file.key);
      }
      await db.transaction(async (tx) => {
        // Checked again on the transaction's own connection, right before the wipe.
        const [here] = await tx.execute<{ db: string }>(sql`select current_database() as db`);
        if (here?.db !== target.database) throw new Error(`Refusing to wipe: connected to "${here?.db}".`);
        const tables = await tx.execute<{ tablename: string }>(sql`select tablename from pg_tables where schemaname = 'public' order by tablename`);
        const list = tables.map((t) => `public."${t.tablename.replace(/"/g, '""')}"`).join(", ");
        if (list) await tx.execute(sql.raw(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`));
        // Newer roster columns the app also adds at runtime (src/lib/agencyInterpreterColumns.ts); Drizzle inserts name them all.
        await tx.execute(sql`ALTER TABLE agency_interpreters ADD COLUMN IF NOT EXISTS email_notifications_enabled BOOLEAN NOT NULL DEFAULT false`);
        // Session revocation (src/db/migrations/manual/0011_user_security.sql), so a fresh demo database has it too.
        await tx.execute(sql`CREATE TABLE IF NOT EXISTS user_security (user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, sessions_valid_after timestamptz NOT NULL, kept_session_id text)`);

        await tx.insert(schema.users).values(people.users);
        await tx.insert(schema.interpreters).values(people.interpreters);
        await tx.insert(schema.agencyInterpreters).values(people.roster);
        await tx.insert(schema.interpreterProfiles).values(people.profiles);
        await tx.insert(schema.availabilityShares).values(people.shares);
        await tx.insert(schema.availabilityRules).values(people.rules);
        await tx.insert(schema.notifications).values(people.notifications);
        await tx.insert(schema.clients).values(clientList.map((c) => ({ id: `demo-${c.key}`, name: c.name, type: c.type, data: clientData(c) })));
        await tx.insert(schema.requests).values(extras ? [...jobs.requests, ...extras.websiteRequests] : jobs.requests);
        await tx.insert(schema.offers).values(jobs.offers);
        await tx.insert(schema.requestActivity).values(jobs.activity);
        if (jobs.legs.length > 0) await tx.insert(schema.mileageLegs).values(jobs.legs);
        if (extras) {
          await tx.insert(interpreterPersonalJobs).values(extras.personalJobs);
          await tx.insert(interpreterExpenses).values(extras.expenses);
          await tx.insert(renewalCycles).values(extras.cycles);
          await tx.insert(ceuEntries).values(extras.ceuEntries);
          await tx.insert(interpreterGlossaryTerms).values(extras.glossary);
        }
      });
    } catch (err) {
      // Nothing was saved: the pictures this run uploaded are removed again.
      await removeObjectsQuietly(uploaded);
      throw err;
    }
    await removeObjectsQuietly(oldKeys);

    const counts = await client<{ table: string; rows: number }[]>`
      select 'users' as table, count(*)::int as rows from users union all select 'interpreters', count(*)::int from interpreters
      union all select 'agency_interpreters', count(*)::int from agency_interpreters union all select 'clients', count(*)::int from clients
      union all select 'requests', count(*)::int from requests union all select 'offers', count(*)::int from offers
      union all select 'timesheets', count(*)::int from timesheets union all select 'mileage_legs', count(*)::int from mileage_legs
      union all select 'request_activity', count(*)::int from request_activity`;
    console.log(`Seeded "${target.database}": ${counts.map((c) => `${c.table}=${c.rows}`).join(", ")}`);
    console.log(`Uploaded ${uploaded.length} on-site signature picture(s); removed ${oldKeys.length} from the previous run.`);
  } finally {
    await client.end();
  }
}

main().catch((err: unknown) => {
  // Never print a connection string: it holds the database password.
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Demo seed failed: ${message.replace(/postgres(ql)?:\/\/\S+/g, "<url>")}`);
  process.exitCode = 1;
});
