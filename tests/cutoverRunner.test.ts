import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * The cutover runner applies migrations by name and checks the tables they make. A migration it does not list is silently not applied,
 * so its lists are held to the migration files themselves.
 */

const root = process.cwd();
const RUNNER = join(root, "scripts", "cutover-0014-0020.mjs");
const MIGRATIONS = join(root, "src", "db", "migrations", "manual");
const read = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const listed = (source: string, name: string): string[] => {
  const body = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\];`).exec(source)?.[1] ?? "";
  return Array.from(body.matchAll(/"([^"]+)"/g), (m) => m[1]);
};

describe("scripts/cutover-0014-0020.mjs", () => {
  it("replaces the 0014-0019 runner, so there is one place to look", () => {
    assert.ok(existsSync(RUNNER));
    assert.equal(existsSync(join(root, "scripts", "cutover-0014-0019.mjs")), false);
  });
  const migrations = readdirSync(MIGRATIONS).filter((f) => /^00(1[4-9]|20)_.*\.sql$/.test(f)).sort();

  it("applies every migration from 0014 to 0020, in order, and nothing else (0021 on has scripts/apply-migration.mjs)", () => {
    assert.deepEqual(listed(read(RUNNER), "FILES"), migrations.map((f) => f.replace(/\.sql$/, "")));
    assert.equal(migrations.length, 7);
    assert.ok(migrations.some((f) => f.startsWith("0020_")));
  });
  it("checks every table those migrations make", () => {
    const made = migrations.flatMap((f) => Array.from(read(join(MIGRATIONS, f)).matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g), (m) => m[1]));
    assert.deepEqual(listed(read(RUNNER), "NEW").sort(), made.sort());
    assert.ok(made.includes("availability_share_links"));
  });
  it("says in its usage line which migrations it covers", () => {
    assert.match(read(RUNNER).split("\n")[0], /0014 to 0020/);
    assert.ok(!read(RUNNER).includes("cutover-0014-0019"));
  });
});
