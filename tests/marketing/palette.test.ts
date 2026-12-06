import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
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
  it("the palette itself does not depend on a theme attribute (only the Dark Mode resets name one, to out-rank it)", () => assert.ok(!block(read("src", "app", "landing.css"), ".terp-landing").includes("data-theme")));
});

describe(".terp-landing under Dark Mode", () => {
  const landing = read("src", "app", "landing.css");
  const tsxIn = (dir: string): string[] => readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? tsxIn(join(dir, e.name)) : e.name.endsWith(".tsx") ? [join(dir, e.name)] : []));
  const sources = tsxIn(join("src", "components", "marketing")).map((f) => read(...f.split(/[\\/]/))).join(" ");
  const usesClass = (c: string): boolean => sources.split(/[^A-Za-z0-9_/\[\]#:.-]+/).some((token) => token === c);
  it("sets color-scheme to light, because Dark Mode sets dark on the page", () => assert.ok(landing.includes("color-scheme: light;")));
  it("resets every class Dark Mode re-points that the page uses, with a selector that beats it", () => {
    // The utility classes themes.css overrides under :root[data-theme="dark"].
    const darkClasses = ["bg-white", "bg-gray-50", "bg-slate-50", "bg-neutral-50", "bg-gray-100", "bg-slate-100", "bg-neutral-100", "bg-stone-100",
      "text-slate-900", "text-slate-800", "text-slate-700", "text-slate-600", "text-slate-500", "text-slate-400", "text-gray-900", "text-gray-800", "text-gray-700", "text-gray-600", "text-gray-500", "text-gray-400",
      "text-neutral-900", "text-neutral-700", "text-neutral-600", "text-neutral-500", "border-gray-100", "border-gray-200", "border-gray-300", "border-slate-100", "border-slate-200", "border-slate-300", "border-stone-200"];
    const used = darkClasses.filter(usesClass);
    assert.ok(used.includes("bg-white") && used.includes("text-slate-600"), "the scan finds the classes the page uses: " + used.join(","));
    for (const c of used) assert.ok(landing.includes(":root[data-theme] .terp-landing ." + c + " {"), c);
    for (const hex of ["F9F9F8", "FBFAF7", "FBFAF6", "F4F3EF", "F5F4F0", "F3F2EE", "EBE8DF"]) {
      if (sources.includes("bg-[#" + hex + "]")) assert.ok(landing.includes('[class*="bg-[#' + hex + ']"]'), hex);
    }
  });
  it("resets the wordmark and the owl mark that Dark Mode recolours", () => {
    assert.ok(landing.includes(":root[data-theme] .terp-landing .brand-wordmark-light {"));
    assert.ok(landing.includes(":root[data-theme] .terp-landing .brand-mark-bare {"));
    assert.ok(landing.toLowerCase().includes("color: #0b3b32"));
  });
});
