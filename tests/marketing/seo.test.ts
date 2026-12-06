import { describe, it } from "node:test";
import assert from "node:assert/strict";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { seoFor } from "@/components/marketing/seo";
import { AGENCY_PREFIXES, INTERPRETER_PREFIXES } from "@/lib/auth/routes";

/** What search engines and the browser are told about the page. */

describe("seoFor", () => {
  it("the real page is indexable and says its own address is /", () => {
    const m = seoFor(false);
    assert.equal(m.alternates?.canonical, "/");
    assert.equal(m.robots, undefined);
    assert.equal(m.title, "terpDESK | Your interpreting business. One place.");
    assert.ok(String(m.description).length > 50);
    assert.ok(JSON.stringify(m.openGraph).includes("/marketing/og.png"));
    assert.ok(JSON.stringify(m.twitter).includes("/marketing/og.png"));
  });
  it("a preview is never indexed, and still points at the real page", () => {
    const m = seoFor(true);
    assert.deepEqual(m.robots, { index: false, follow: false });
    assert.equal(m.alternates?.canonical, "/");
  });
});

describe("robots.txt", () => {
  const rules = robots().rules;
  const rule = Array.isArray(rules) ? rules[0] : rules;
  const disallow = ([] as string[]).concat(rule.disallow ?? []);
  const allow = ([] as string[]).concat(rule.allow ?? []);
  it("allows the page and the two legal pages", () => {
    for (const p of ["/", "/terms", "/privacy"]) assert.ok(allow.includes(p), p);
  });
  it("keeps crawlers out of every signed-in area and every private link", () => {
    for (const p of [...AGENCY_PREFIXES, ...INTERPRETER_PREFIXES, "/api/", "/open-times/", "/timesheet/", "/job-details/", "/book", "/verify-claim", "/reset-password", "/signup"]) assert.ok(disallow.includes(p), p);
  });
  it("names the sitemap on the app's own address", () => assert.match(String(robots().sitemap), /\/sitemap\.xml$/));
});

describe("sitemap.xml", () => {
  it("lists exactly the page and the two legal pages", () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    assert.deepEqual(urls, ["/", "/terms", "/privacy"]);
  });
});

describe("headers on /", () => {
  it("adds the three safe headers to the front page and keeps the open-times rule", async () => {
    const config = (await import("../../next.config.mjs")).default as { headers: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]> };
    const rules = await config.headers();
    const front = rules.find((r) => r.source === "/");
    assert.ok(front);
    const map = Object.fromEntries(front.headers.map((h) => [h.key, h.value]));
    assert.deepEqual(map, { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Permissions-Policy": "camera=(), microphone=(), geolocation=()" });
    assert.ok(rules.some((r) => r.source === "/open-times/:token*"));
  });
});

describe("the description", () => {
  it("does not promise billing preparation while it is Coming soon", () => assert.ok(!/billing/i.test(String(seoFor(false).description))));
});
