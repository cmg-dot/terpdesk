import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { encode } from "next-auth/jwt";
import { isLandingPreview } from "@/lib/marketing/preview";

/** `/?preview=1` shows the landing page to a signed-in reviewer; nothing else about the redirects changes. */

describe("isLandingPreview", () => {
  it("is true only for the front page with preview=1", () => {
    for (const [path, search] of [["/", "?preview=1"], ["/", "?a=2&preview=1"], ["/", "?preview=1&a=2"]] as const) assert.equal(isLandingPreview(path, search), true, `${path}${search}`);
  });
  it("is false for anything else", () => {
    for (const [path, search] of [
      ["/", ""], ["/", "?preview=2"], ["/", "?preview="], ["/", "?preview=1&preview=2"], ["/", "?preview=true"], ["/", "?Preview=1"],
      ["/login", "?preview=1"], ["/dashboard", "?preview=1"], ["//", "?preview=1"], ["/x", "?preview=1"],
    ] as const) assert.equal(isLandingPreview(path, search), false, `${path}${search}`);
  });
});

describe("the middleware", () => {
  const SECRET = "marketing-preview-test-secret";
  let middleware: (req: NextRequest) => Promise<Response>;
  before(async () => {
    process.env.NEXTAUTH_SECRET = SECRET;
    ({ middleware } = (await import("@/middleware")) as unknown as { middleware: typeof middleware });
  });
  const cookie = async (role: "agency" | "interpreter", idleMs = 0): Promise<string> => {
    const token = await encode({ secret: SECRET, token: { sub: "u1", id: "u1", role, interpreterId: role === "interpreter" ? "i1" : null, lastActivityAt: Date.now() - idleMs, authAt: Date.now() - idleMs, sid: "s" } });
    return `next-auth.session-token=${token}`;
  };
  const visit = (path: string, cookieHeader?: string) => middleware(new NextRequest(`http://localhost${path}`, { headers: cookieHeader ? { cookie: cookieHeader } : {} }));
  const passes = (res: Response): boolean => res.headers.get("x-middleware-next") === "1";
  const where = (res: Response): string | null => {
    const location = res.headers.get("location");
    return location ? new URL(location).pathname : null;
  };

  it("shows the page to a signed-out visitor, with or without preview", async () => {
    assert.ok(passes(await visit("/")));
    assert.ok(passes(await visit("/?preview=1")));
  });
  it("sends a signed-in visitor to their workspace, as before", async () => {
    assert.equal(where(await visit("/", await cookie("agency"))), "/dashboard");
    assert.equal(where(await visit("/", await cookie("interpreter"))), "/interpreter-home");
  });
  it("lets a signed-in visitor see the page with preview=1", async () => {
    assert.ok(passes(await visit("/?preview=1", await cookie("agency"))));
    assert.ok(passes(await visit("/?preview=1", await cookie("interpreter"))));
  });
  it("does not widen the exception: other values and other pages still redirect", async () => {
    assert.equal(where(await visit("/?preview=2", await cookie("agency"))), "/dashboard");
    assert.equal(where(await visit("/?preview=true", await cookie("interpreter"))), "/interpreter-home");
    assert.equal(where(await visit("/login?preview=1", await cookie("agency"))), "/dashboard");
    assert.equal(where(await visit("/signup/interpreter?preview=1", await cookie("interpreter"))), "/interpreter-home");
  });
  it("counts an idle-expired session as signed out", async () => {
    assert.ok(passes(await visit("/?preview=1", await cookie("agency", 31 * 60_000))));
    assert.ok(passes(await visit("/", await cookie("interpreter", 31 * 60_000))));
  });
});
