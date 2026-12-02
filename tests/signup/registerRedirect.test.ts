import { before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

/** /register is gone: asking for it is answered with a real redirect (not a page that redirects once scripts run), keeping the query. */

let middleware: (req: NextRequest) => Promise<Response>;
let config: { matcher: string[] };

before(async () => {
  ({ middleware, config } = (await import("@/middleware")) as unknown as { middleware: typeof middleware; config: typeof config });
});

const visit = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) => middleware(new NextRequest(`http://localhost${path}`, init));

describe("/register", () => {
  it("answers 308 to /signup/interpreter, whatever the method", async () => {
    for (const method of ["GET", "HEAD", "POST"]) {
      const res = await visit("/register", { method });
      assert.deepEqual([res.status, res.headers.get("location")], [308, "http://localhost/signup/interpreter"], method);
    }
  });
  it("keeps the query exactly", async () => {
    const res = await visit("/register?from=old&utm_source=a%20b");
    assert.equal(res.status, 308);
    assert.equal(res.headers.get("location"), "http://localhost/signup/interpreter?from=old&utm_source=a%20b");
  });
  it("is watched by the middleware, and nothing else near it is redirected", async () => {
    assert.ok(config.matcher.includes("/register"));
    assert.equal(config.matcher.filter((m) => m.includes("register")).length, 1);
    for (const path of ["/registered", "/register/x", "/signup/interpreter"]) {
      const res = await visit(path);
      assert.notEqual(res.status, 308, path);
    }
  });
});
