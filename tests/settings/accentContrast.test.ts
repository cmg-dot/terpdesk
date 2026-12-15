import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { contrast } from "@/lib/darkScheme/color";

/**
 * Every interpreter accent keeps text readable in both schemes. The tokens are read from the CSS itself (globals.css, then
 * interpreter-scheme.css in cascade order), so a colour changed later is checked too. WCAG 2 ratios.
 */

const read = (...p: string[]): string => readFileSync(join(process.cwd(), ...p), "utf8").replace(/\r\n/g, "\n");
const block = (css: string, selector: string): Map<string, string> => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `${selector} block`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return new Map(Array.from(body.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm), (m) => [m[1], m[2].trim()] as [string, string]));
};

const root = block(read("src", "app", "globals.css"), ":root");
const scheme = read("src", "app", "interpreter-scheme.css");
const themes = read("src", "app", "themes.css");
/** Forest Teal (interpreter "teal", agency "default"), the shared accents, Plum (interpreters) and ASL Professionals (agency staff). */
const ACCENTS = ["teal", "ocean", "sage", "plum", "asl"] as const;
const lightBlock = (a: string): Map<string, string> =>
  a === "teal" ? new Map() : a === "asl" ? block(themes, ':root[data-theme="asl_professionals"]') : block(scheme, `:root[data-accent="${a}"]`);
const darkBlock = (a: string): Map<string, string> => (a === "teal" ? new Map() : block(scheme, `:root[data-scheme="dark"][data-accent="${a}"]`));
const darkBase = block(scheme, ':root[data-scheme="dark"]');

/** The tokens in force, later blocks winning, with var() references resolved. */
const tokensFor = (accent: string, dark: boolean): ((name: string) => string) => {
  const layers = dark ? [root, lightBlock(accent), darkBase, darkBlock(accent)] : [root, lightBlock(accent)];
  const merged = new Map<string, string>();
  for (const layer of layers) for (const [k, v] of Array.from(layer.entries())) merged.set(k, v);
  const get = (name: string): string => {
    const v = merged.get(name) ?? assert.fail(`${name} missing (${accent}, ${dark ? "dark" : "light"})`);
    const ref = /^var\((--[\w-]+)\)$/.exec(v);
    return ref ? get(ref[1]) : v;
  };
  return get;
};

const CARD_DARK = "#1F2937";
const RAISED_DARK = "#374151";

const check = (label: string, fg: string, bg: string, min: number) => {
  const ratio = contrast(fg, bg);
  assert.ok(ratio >= min, `${label}: ${ratio.toFixed(2)} < ${min}`);
};

for (const dark of [false, true]) {
  describe(`interpreter accents, ${dark ? "dark" : "light"} scheme`, () => {
    for (const accent of ACCENTS) {
      const t = tokensFor(accent, dark);
      it(`${accent}: white text on buttons, pills, the sidebar and the stats band is at least 4.5:1`, () => {
        for (const name of ["--forest", "--forest-hover", "--forest-bright", "--forest-bright-hover", "--pill", "--sidebar", "--stats"]) check(`${accent} white on ${name}`, "#FFFFFF", t(name), 4.5);
      });
      it(`${accent}: nav text, tinted chips and mint chips are at least 4.5:1`, () => {
        const pairs: [string, string][] = [["--sidebar-muted", "--sidebar"], ["--stats-label", "--stats"], ["--tint-ink", "--tint"], ["--mint-pale-ink", "--mint-pale"], ["--mint-ink-rgb", "--mint-rgb"], ["--mint-ink-rgb", "--mint-strong-rgb"]];
        for (const [fg, bg] of pairs) check(`${accent} ${fg} on ${bg}`, t(fg), t(bg), 4.5);
      });
      it(`${accent}: body, secondary and brand-coloured text on the page and its cards is at least 4.5:1`, () => {
        const surfaces = dark ? [t("--canvas"), CARD_DARK, RAISED_DARK] : [t("--canvas"), "#FFFFFF"];
        for (const bg of surfaces) for (const fg of ["--ink", "--sage", "--accent-text", "--placeholder"]) check(`${accent} ${fg} on ${bg}`, t(fg), bg, 4.5);
      });
      it(`${accent}: the brand colour stands out from the page and the cards for focus rings, borders and the chosen swatch (3:1)`, () => {
        for (const bg of dark ? [t("--canvas"), CARD_DARK] : [t("--canvas"), "#FFFFFF"]) check(`${accent} --forest on ${bg}`, t("--forest"), bg, 3);
      });
    }
  });
}

describe("what an accent may change", () => {
  it("a light accent re-points brand tokens only, never the page, text or alert colours", () => {
    // ASL Professionals is the agency's full branded theme (its own warm page), so only the shared accents are held to this.
    for (const accent of ["ocean", "sage", "plum"]) {
      for (const name of ["--canvas", "--ink", "--sage", "--badge", "--badge-ink", "--foreground", "--background"]) assert.ok(!lightBlock(accent).has(name), `${accent} overrides ${name}`);
    }
  });
  it("the dark scheme keeps the alert badge as it is", () => assert.ok(!darkBase.has("--badge") && !darkBase.has("--badge-ink")));
  it("ASL Professionals keeps its gold badge and gold active-item marker in dark, still readable", () => {
    const t = tokensFor("asl", true);
    assert.equal(t("--badge"), "#D4AF37");
    check("asl badge ink on gold", t("--badge-ink"), t("--badge"), 4.5);
    check("asl gold marker on the dark rail", t("--nav-bar"), t("--sidebar"), 3);
  });
  it("the agency themes file no longer carries the retired Ocean Blue or the old Dark Mode", () => {
    assert.ok(!themes.includes('data-theme="ocean"') && !themes.includes('data-theme="dark"'));
  });
  it("nothing in interpreter-scheme.css applies without an appearance attribute (or is the Pro card's own class), so signed-out pages are untouched", () => {
    const selectors = Array.from(scheme.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g), (m) => m[1].trim()).filter((s) => !s.startsWith("@"));
    assert.ok(selectors.length >= 10);
    for (const s of selectors) assert.match(s, /^(:root\[data-(accent|scheme)="[a-z]+"\]|\.pro-wash$)/, s);
  });
});
