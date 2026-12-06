import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The landing page is always forest and cream: a workspace theme (the ASL Professionals purple, Dark) can never reach it. */

const read = (...p: string[]): string => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");
const block = (css: string, selector: string): string => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block`);
  return css.slice(start, css.indexOf("\n}", start));
};
const tokens = (body: string): Map<string, string> => new Map(Array.from(body.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm), (m) => [m[1], m[2].trim()] as [string, string]));

describe(".terp-landing", () => {
  const root = tokens(block(read("src", "app", "globals.css"), ":root"));
  const landing = tokens(block(read("src", "app", "landing.css"), ".terp-landing"));
  it("re-declares every colour token of the default palette with the same value", () => {
    assert.ok(root.size > 40);
    const missing = Array.from(root.keys()).filter((k) => !landing.has(k));
    assert.deepEqual(missing, []);
    for (const [k, v] of Array.from(root.entries())) assert.equal(landing.get(k), v, k);
  });
  it("does not depend on a theme attribute", () => assert.ok(!/data-theme/.test(read("src", "app", "landing.css"))));
});
