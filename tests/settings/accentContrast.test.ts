import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Every interpreter accent keeps text readable: the contrast is computed from the CSS itself (globals.css for Forest Teal,
 * themes.css for the others), so a hex changed later is checked too. WCAG 2 ratios.
 */

const read = (...p: string[]): string => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");
const block = (css: string, selector: string): Map<string, string> => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return new Map(Array.from(body.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm), (m) => [m[1], m[2].trim()] as [string, string]));
};

const channel = (c: number): number => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const rgbOf = (value: string): [number, number, number] => {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) as [number, number, number];
  const triplet = /^(\d+) (\d+) (\d+)$/.exec(value);
  assert.ok(triplet, `colour: ${value}`);
  return [Number(triplet[1]), Number(triplet[2]), Number(triplet[3])];
};
const luminance = (value: string): number => {
  const [r, g, b] = rgbOf(value).map(channel);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const root = block(read("src", "app", "globals.css"), ":root");
const themes = read("src", "app", "themes.css");
const ACCENTS: [string, Map<string, string>][] = [
  ["default", root],
  ["slate", block(themes, ':root[data-theme="slate"]')],
  ["sage", block(themes, ':root[data-theme="sage"]')],
  ["plum", block(themes, ':root[data-theme="plum"]')],
];
// An accent overrides brand tokens only; the page colour comes from :root.
const token = (tokens: Map<string, string>, name: string): string => tokens.get(name) ?? root.get(name) ?? assert.fail(`${name} missing`);

describe("interpreter accent contrast", () => {
  for (const [id, tokens] of ACCENTS) {
    it(`${id}: white text on its buttons, pill and sidebar is at least 4.5:1`, () => {
      for (const name of ["--forest", "--forest-hover", "--forest-bright", "--forest-bright-hover", "--pill", "--sidebar"]) {
        const ratio = contrast("#FFFFFF", token(tokens, name));
        assert.ok(ratio >= 4.5, `${id} ${name}: ${ratio.toFixed(2)}`);
      }
    });
    it(`${id}: muted nav text, tinted chips and mint chips are at least 4.5:1`, () => {
      const pairs: [string, string][] = [["--sidebar-muted", "--sidebar"], ["--tint-ink", "--tint"], ["--mint-pale-ink", "--mint-pale"], ["--mint-ink-rgb", "--mint-rgb"], ["--mint-ink-rgb", "--mint-strong-rgb"]];
      for (const [fg, bg] of pairs) {
        const ratio = contrast(token(tokens, fg), token(tokens, bg));
        assert.ok(ratio >= 4.5, `${id} ${fg} on ${bg}: ${ratio.toFixed(2)}`);
      }
    });
    it(`${id}: the brand colour stands out from the page for focus rings and the chosen swatch (at least 3:1)`, () => {
      const ratio = contrast(token(tokens, "--forest"), token(tokens, "--canvas"));
      assert.ok(ratio >= 3, `${id}: ${ratio.toFixed(2)}`);
    });
  }

  it("an accent never re-points the page, text or alert colours", () => {
    for (const [id, tokens] of ACCENTS.slice(1)) {
      for (const name of ["--canvas", "--ink", "--sage", "--badge", "--badge-ink", "--foreground", "--background"]) assert.ok(!tokens.has(name), `${id} overrides ${name}`);
    }
  });
});
