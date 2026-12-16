import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as { React?: typeof React }).React = React;

/**
 * The "Platform" entry on both Settings pages: only for a login whose CURRENT database email is in PLATFORM_ADMIN_EMAILS. For everyone
 * else nothing at all is rendered: no card, no link to /platform, and never the list itself.
 */

const LIST = "owner@example.org, second@example.org";
let dbEmail: string | null = "owner@example.org";
let dbFails = false;
let entry: typeof import("@/components/settings/PlatformSettingsSection");
let access: typeof import("@/lib/platform/access");

before(async () => {
  mock.module("next-auth", { namedExports: { getServerSession: async () => null } });
  mock.module("@/lib/auth/options", { namedExports: { authOptions: {} } });
  mock.module("@/lib/audit", { namedExports: { writeAuditLog: async () => undefined } });
  mock.module("@/db", {
    namedExports: {
      db: {
        select: () => ({
          from: () => ({
            where: () => ({
              limit: async () => {
                if (dbFails) throw new Error("db down");
                return dbEmail === null ? [] : [{ email: dbEmail }];
              },
            }),
          }),
        }),
      },
    },
  });
  access = await import("@/lib/platform/access");
  entry = await import("@/components/settings/PlatformSettingsSection");
});

beforeEach(() => {
  process.env.PLATFORM_ADMIN_EMAILS = LIST;
  dbEmail = "owner@example.org";
  dbFails = false;
});

const render = async (userId: string | undefined) => {
  const el = await entry.PlatformSettingsSection({ userId });
  return el === null ? "" : renderToStaticMarkup(el);
};

describe("isPlatformAdmin", () => {
  it("is true only for a login whose database email is on the list", async () => {
    assert.equal(await access.isPlatformAdmin("u1"), true);
    dbEmail = "SECOND@example.org";
    assert.equal(await access.isPlatformAdmin("u1"), true);
    dbEmail = "someone@example.org";
    assert.equal(await access.isPlatformAdmin("u1"), false);
  });
  it("is false with no login, a missing login, a database error, or no list", async () => {
    assert.equal(await access.isPlatformAdmin(undefined), false);
    dbEmail = null;
    assert.equal(await access.isPlatformAdmin("u1"), false);
    dbEmail = "owner@example.org";
    dbFails = true;
    assert.equal(await access.isPlatformAdmin("u1"), false);
    dbFails = false;
    delete process.env.PLATFORM_ADMIN_EMAILS;
    assert.equal(await access.isPlatformAdmin("u1"), false);
  });
});

describe("the Settings Platform section", () => {
  it("an owner sees the Platform card with Open Platform linking to /platform", async () => {
    const html = await render("u1");
    assert.ok(html.includes('href="/platform"'));
    assert.ok(html.includes("Open Platform"));
    assert.ok(html.includes(">Platform</h2>"));
    assert.ok(!html.includes("second@example.org") && !html.includes("PLATFORM_ADMIN_EMAILS"), "never the list");
    assert.ok(!html.includes("—"));
  });
  it("a regular agency or interpreter login gets nothing at all", async () => {
    dbEmail = "staff@agency.org";
    assert.equal(await render("u1"), "");
    assert.equal(await render(undefined), "");
  });
  it("both Settings pages render it, from the signed-in login's id", () => {
    for (const p of [["(dashboard)", "settings", "page.tsx"], ["(interpreter)", "interpreter-settings", "page.tsx"]]) {
      const src = readFileSync(join(process.cwd(), "src", "app", ...p), "utf8");
      assert.match(src, /await PlatformSettingsSection\(\{ userId: session\?\.user\?\.id \}\)/, p.join("/"));
      assert.ok(!src.includes("PLATFORM_ADMIN_EMAILS"), "the pages never read the list themselves");
    }
  });
});
