import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

/**
 * The live check of migration 0024's triggers: on a throwaway LOCAL copy of terpdesk_shots, a published version and a signature can never be
 * changed or deleted, and a second signature for the same interpreter, period and version is refused. Runs only when
 * TERPDESK_LOCAL_PG_ADMIN points at a localhost Postgres admin database; skipped otherwise (CI, other machines). Never any other host.
 */

const ADMIN = process.env.TERPDESK_LOCAL_PG_ADMIN ?? "";
const host = (() => {
  try {
    return new URL(ADMIN).hostname;
  } catch {
    return "";
  }
})();
const enabled = ["localhost", "127.0.0.1"].includes(host);
const DB = "terpdesk_cf_trigger_test";
const SQL = readFileSync(join(process.cwd(), "src", "db", "migrations", "manual", "0024_confidentiality_forms.sql"), "utf8");
const HASH = "a".repeat(64);

describe("0024 triggers on a real database", { skip: enabled ? false : "set TERPDESK_LOCAL_PG_ADMIN to a localhost admin URL to run" }, () => {
  let admin: ReturnType<typeof postgres>;
  let c: ReturnType<typeof postgres>;
  let versionId = "";
  let signatureId = "";
  let staffId = "";

  before(async () => {
    admin = postgres(ADMIN, { max: 1, onnotice: () => undefined });
    await admin.unsafe(`DROP DATABASE IF EXISTS ${DB}`);
    await admin.unsafe(`CREATE DATABASE ${DB} TEMPLATE terpdesk_shots`);
    const url = new URL(ADMIN);
    url.pathname = `/${DB}`;
    c = postgres(url.toString(), { max: 1, onnotice: () => undefined });
    // The copy's template may already hold schema-built versions of these tables (no checks, no triggers): start from the migration's own.
    await c.unsafe("DROP TABLE IF EXISTS confidentiality_reminders, confidentiality_form_signatures, confidentiality_form_versions CASCADE");
    await c.unsafe(SQL);
    await c.unsafe(SQL); // idempotent
    const [interpreter] = await c`select id from interpreters limit 1`;
    [{ id: staffId }] = await c`insert into users (email, password_hash, name, role) values ('publisher@example.invalid', 'x', 'Publisher', 'agency') returning id`;
    [{ id: versionId }] = await c`insert into confidentiality_form_versions (agency_id, title, body, text_sha256, effect, effective_period, published_by, published_by_name)
      values ('agency-1', 'Confidentiality agreement', 'I will keep all client information confidential at all times.', ${HASH}, 'next_cycle', '2027-H1', ${staffId}, 'Staff') returning id`;
    [{ id: signatureId }] = await c`insert into confidentiality_form_signatures (agency_id, interpreter_id, form_version_id, period_key, text_sha256, typed_name)
      values ('agency-1', ${interpreter.id}, ${versionId}, '2027-H1', ${HASH}, 'Morgan Vale') returning id`;
  });

  after(async () => {
    await c?.end();
    await admin?.unsafe(`DROP DATABASE IF EXISTS ${DB}`);
    await admin?.end();
  });

  it("a published version can't be edited or deleted", async () => {
    await assert.rejects(c`update confidentiality_form_versions set title = 'Changed' where id = ${versionId}`, /cannot be changed/);
    await assert.rejects(c`delete from confidentiality_form_versions where id = ${versionId}`, /cannot be changed/);
  });
  it("a signature can't be edited or deleted", async () => {
    await assert.rejects(c`update confidentiality_form_signatures set typed_name = 'Someone Else' where id = ${signatureId}`, /cannot be changed/);
    await assert.rejects(c`delete from confidentiality_form_signatures where id = ${signatureId}`, /cannot be changed/);
  });
  it("one signature per interpreter, period and version", async () => {
    await assert.rejects(
      c`insert into confidentiality_form_signatures (agency_id, interpreter_id, form_version_id, period_key, text_sha256, typed_name)
        select agency_id, interpreter_id, form_version_id, period_key, text_sha256, typed_name from confidentiality_form_signatures where id = ${signatureId}`,
      /duplicate key|unique/i,
    );
  });
  it("deleting the staff login that published a text still works, and the version keeps the publisher's name (review fix)", async () => {
    await c`delete from users where id = ${staffId}`;
    const [v] = await c`select published_by_name from confidentiality_form_versions where id = ${versionId}`;
    assert.equal(v.published_by_name, "Staff");
  });
  it("a reminder claim can be released", async () => {
    const [s] = await c`select interpreter_id from confidentiality_form_signatures where id = ${signatureId}`;
    await c`insert into confidentiality_reminders (interpreter_id, period_key, form_version_id) values (${s.interpreter_id}, '2027-H1', ${versionId})`;
    const gone = await c`delete from confidentiality_reminders where interpreter_id = ${s.interpreter_id} returning 1`;
    assert.equal(gone.length, 1);
  });
});
