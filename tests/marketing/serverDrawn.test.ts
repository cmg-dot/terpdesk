import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isServerDrawnPage } from "@/lib/marketing/entry";

/**
 * The app's root provider draws nothing until the browser has loaded the workspace's data, so most pages are empty in the server HTML.
 * The public pages use none of that data and must be in the HTML for crawlers and for visitors without JavaScript.
 */

describe("isServerDrawnPage", () => {
  it("is true for the front page, the two legal pages and the shared open-times pages", () => {
    for (const p of ["/", "/terms", "/privacy", "/open-times/abc123", "/open-times/x/y"]) assert.equal(isServerDrawnPage(p), true, p);
  });
  it("is false for everything else, including near misses", () => {
    for (const p of ["/login", "/dashboard", "/termsx", "/privacy/x", "/open-times", "/jobs/1", "", null, undefined]) assert.equal(isServerDrawnPage(p as string | null | undefined), false, String(p));
  });
  it("is what the root provider uses to decide to draw before loading", () => {
    const source = readFileSync(join(process.cwd(), "src", "context", "GlobalContext.tsx"), "utf8");
    assert.ok(source.includes("isServerDrawnPage(usePathname())"));
    assert.ok(source.includes("!isLoaded && !drawnOnServer"));
  });
});
