import { before, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * /platform is for the platform owners only. Anyone whose CURRENT database email is not in PLATFORM_ADMIN_EMAILS gets a plain 404,
 * signed out or in, and the middleware never sends /platform to a sign-in page (which would reveal it exists).
 */

type Session = { user: { id: string; role: string; idleExpired?: boolean; email?: string } } | null;
let session: Session = null;
let dbEmail: string | null = null;
let dbFails = false;
let audits: { userId?: string | null; userEmail?: string | null; action: string; details?: string | null }[] = [];
let access: typeof import("@/lib/platform/access");

before(async () => {
  mock.module("next-auth", { namedExports: { getServerSession: async () => session } });
  mock.module("@/lib/auth/options", { namedExports: { authOptions: {} } });
  mock.module("@/lib/audit", { namedExports: { writeAuditLog: async (e: (typeof audits)[number]) => void audits.push(e) } });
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
});

beforeEach(() => {
  process.env.PLATFORM_ADMIN_EMAILS = " Owner@Example.org, second@example.org ";
  session = { user: { id: "u1", role: "agency", email: "owner@example.org" } };
  dbEmail = "owner@example.org";
  dbFails = false;
  audits = [];
});

const isNotFound = (err: unknown) => (err as { digest?: string })?.digest === "NEXT_NOT_FOUND" || (err as Error)?.message === "NEXT_NOT_FOUND";
const rejects404 = async (label: string) => assert.rejects(access.requirePlatformAdmin(), isNotFound, label);

describe("the allowlist", () => {
  it("is comma-separated, trimmed and case-insensitive; empty or unset lets nobody in", () => {
    assert.ok(access.isPlatformAdminEmail("OWNER@example.org", " Owner@Example.org, second@example.org "));
    assert.ok(access.isPlatformAdminEmail(" second@example.org ", "owner@example.org,second@example.org"));
    assert.ok(!access.isPlatformAdminEmail("third@example.org", "owner@example.org,second@example.org"));
    for (const raw of ["", " , ,"]) assert.ok(!access.isPlatformAdminEmail("owner@example.org", raw), String(raw));
    assert.ok(!access.isPlatformAdminEmail("", "owner@example.org"));
    assert.ok(!access.isPlatformAdminEmail(null, "owner@example.org"));
  });
});

describe("requirePlatformAdmin", () => {
  it("lets an allowlisted owner in, whatever their role, with the email read from the database", async () => {
    for (const role of ["agency", "interpreter"]) {
      session = { user: { id: "u1", role, email: "stale@example.org" } };
      const admin = await access.requirePlatformAdmin();
      assert.deepEqual(admin, { userId: "u1", email: "owner@example.org", role });
    }
  });

  it("is a 404 for anyone signed out", () => {
    session = null;
    return rejects404("signed out");
  });

  it("is a 404 for a login idle past the limit", () => {
    session = { user: { id: "u1", role: "agency", idleExpired: true } };
    return rejects404("idle");
  });

  it("is a 404 for a signed-in login that is not on the list", () => {
    dbEmail = "someone@example.org";
    return rejects404("not listed");
  });

  it("trusts the database, not the cookie: a cookie that still says an owner's email does not get in", () => {
    session = { user: { id: "u1", role: "agency", email: "owner@example.org" } };
    dbEmail = "changed@example.org";
    return rejects404("changed email");
  });

  it("is a 404 when the login no longer exists, when the database cannot be read, or when the list is unset", async () => {
    dbEmail = null;
    await rejects404("deleted login");
    dbEmail = "owner@example.org";
    dbFails = true;
    await rejects404("db down");
    dbFails = false;
    delete process.env.PLATFORM_ADMIN_EMAILS;
    await rejects404("unset list");
  });

  it("writes no audit line for someone turned away", async () => {
    dbEmail = "someone@example.org";
    await rejects404("not listed");
    assert.equal(audits.length, 0);
  });
});

describe("logPlatformView", () => {
  it("records who looked at which tab, nothing more", async () => {
    await access.logPlatformView({ userId: "u1", email: "owner@example.org", role: "agency" }, "tab=accounts; show=all");
    assert.deepEqual(audits, [{ userId: "u1", userEmail: "owner@example.org", action: "platform_viewed", details: "tab=accounts; show=all" }]);
  });
});

describe("routing", () => {
  it("no workspace role owns /platform, so the role routing never sends it to a sign-in page", async () => {
    const { requiredRoleForPath } = await import("@/lib/auth/routes");
    for (const p of ["/platform", "/platform/x"]) assert.equal(requiredRoleForPath(p), null, p);
  });

  it("the layout, its metadata and the page all run the database guard, and the shell is not indexed", () => {
    const layout = readFileSync(join(process.cwd(), "src", "app", "platform", "layout.tsx"), "utf8");
    assert.equal(layout.split("await requirePlatformAdmin()").length - 1, 2, "layout and generateMetadata");
    assert.ok(!/export const metadata/.test(layout), "no static title an outsider could read");
    assert.match(layout, /index: false/);
    assert.match(readFileSync(join(process.cwd(), "src", "app", "platform", "page.tsx"), "utf8"), /await requirePlatformAdmin\(\)/);
  });
});

describe("the middleware's first gate: a true 404 status, never a sign-in redirect", () => {
  const SECRET = "platform-test-secret-not-a-real-one";
  let middleware: (req: import("next/server").NextRequest) => Promise<Response>;
  let NextRequestCtor: typeof import("next/server").NextRequest;
  before(async () => {
    process.env.NEXTAUTH_SECRET = SECRET;
    ({ middleware } = await import("@/middleware"));
    ({ NextRequest: NextRequestCtor } = await import("next/server"));
  });
  const cookie = async (email: string, idleMs = 0) => {
    const { encode } = await import("next-auth/jwt");
    const token = await encode({ secret: SECRET, token: { sub: "u1", id: "u1", email, role: "agency", interpreterId: null, lastActivityAt: Date.now() - idleMs, authAt: Date.now(), sid: "s" } });
    return `next-auth.session-token=${token}`;
  };
  const visit = (path: string, c?: string) => middleware(new NextRequestCtor(`http://localhost${path}`, { headers: c ? { cookie: c } : {} }));
  const hidden = (res: Response) => {
    assert.equal(res.headers.get("location"), null, "never a redirect");
    const rewrite = res.headers.get("x-middleware-rewrite");
    assert.ok(rewrite && !new URL(rewrite).pathname.startsWith("/platform"), `rewritten away from /platform: ${rewrite}`);
  };

  it("signed out, idle, or signed in with an email not on the list: rewritten to a page that does not exist", async () => {
    for (const path of ["/platform", "/platform?tab=health", "/platform/anything"]) hidden(await visit(path));
    hidden(await visit("/platform", await cookie("someone@example.org")));
    hidden(await visit("/platform", await cookie("owner@example.org", 45 * 60_000)));
  });

  it("an owner's cookie goes on to the page, where the database check decides", async () => {
    const res = await visit("/platform?tab=accounts", await cookie("OWNER@example.org"));
    assert.equal(res.headers.get("x-middleware-next"), "1");
  });

  it("the matcher covers /platform", () => {
    const source = readFileSync(join(process.cwd(), "src", "middleware.ts"), "utf8");
    assert.match(source, /"\/platform"/);
    assert.match(source, /"\/platform\/:path\*"/);
  });
});
