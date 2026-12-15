import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { contrast, luminance, over, parseColor } from "@/lib/darkScheme/color";
import { DARK, darkValue, parseColorClass } from "@/lib/darkScheme/remap";
import { NOT_PAPER, ROOT, collectColorClasses, ruleFor } from "@/lib/darkScheme/build";
import { generateInterpreterDarkCss } from "@/lib/darkScheme/generate";

/** The interpreter dark scheme's class remap (lib/darkScheme) and the stylesheet generated from it. */

const dv = (token: string): string | null => darkValue(parseColorClass(token) ?? assert.fail(`not a colour class: ${token}`));
const rule = (token: string) => ruleFor(parseColorClass(token) ?? assert.fail(token));

describe("collectColorClasses", () => {
  it("finds colour classes with their variants, arbitrary values and opacities, and nothing else", () => {
    const found = collectColorClasses([
      `<div className="rounded bg-white hover:bg-gray-50 text-[13px] border-2 border-[#EBE8DF] text-[var(--forest)] md:bg-emerald-50/60 [&::-webkit-scrollbar]:bg-white" />`,
      `const TONE = { ok: "bg-emerald-50 text-emerald-700 ring-emerald-600/20", bad: "group-hover:text-red-700" };`,
      `// a sentence about getting to-white or back-to-black is not a class: tobg-white`,
    ]);
    assert.deepEqual(found, ["bg-emerald-50", "bg-white", "border-[#EBE8DF]", "group-hover:text-red-700", "hover:bg-gray-50", "md:bg-emerald-50/60", "ring-emerald-600/20", "text-[var(--forest)]", "text-emerald-700", "to-white"]);
  });
});

describe("darkValue", () => {
  it("pale surfaces turn dark: white and greys to the card ladder, tints to a soft wash of their hue", () => {
    assert.equal(dv("bg-white"), DARK.card);
    assert.equal(dv("bg-gray-50"), DARK.inset);
    assert.equal(dv("bg-[#F5F4F0]"), DARK.inset);
    assert.equal(dv("bg-gray-200"), DARK.raised);
    assert.equal(dv("bg-white/80"), "rgb(31 41 55 / 0.8)");
    for (const t of ["bg-emerald-50", "bg-amber-50", "bg-red-50", "bg-blue-100", "bg-[#E6F4EA]", "bg-amber-400"]) {
      const v = parseColor(dv(t) ?? assert.fail(t)) ?? assert.fail(t);
      assert.ok(luminance(over(v, parseColor(DARK.card)!)) < 0.12, `${t} still glares: ${dv(t)}`);
    }
  });

  it("solid colours and dark surfaces stay as they are", () => {
    for (const t of ["bg-emerald-600", "bg-red-600", "bg-slate-900", "bg-black/50", "bg-[var(--forest)]", "text-white", "text-emerald-100", "border-gray-700"]) assert.equal(dv(t), null, t);
  });

  it("text too dark for a dark card is lifted to at least 4.5:1 on the raised grey and on its own hue's chip", () => {
    assert.equal(dv("text-slate-900"), "#F3F4F6");
    assert.equal(dv("text-gray-600"), "#D1D5DB");
    for (const t of ["text-gray-400", "text-gray-500", "text-emerald-700", "text-amber-800", "text-red-600", "text-[#A0522D]", "text-[#137333]", "text-blue-700", "text-black"]) {
      const v = dv(t) ?? assert.fail(`${t} kept`);
      assert.ok(contrast(v, DARK.raised) >= 4.5, `${t} -> ${v}`);
      const hue = t.match(/text-(\w+)-\d+/)?.[1];
      if (hue && !["gray", "slate"].includes(hue)) {
        const chip = parseColor(dv(`bg-${hue}-50`)!)!;
        assert.ok(contrast(v, over(chip, parseColor(DARK.raised)!)) >= 4.5, `${t} on its chip`);
      }
    }
  });

  it("light borders become dark hairlines", () => {
    assert.equal(dv("border-gray-200"), DARK.raised);
    assert.equal(dv("border-[#EBE8DF]"), DARK.raised);
    assert.match(dv("border-emerald-200") ?? "", /^rgb\(\d+ \d+ \d+ \/ 0\.4\)$/);
  });

  it("brand tokens used as text take the light brand tint; canvas-coloured text on a brand button turns white", () => {
    for (const t of ["text-[var(--forest)]", "hover:text-[var(--forest)]", "text-[var(--forest-bright)]", "text-[var(--pill)]"]) assert.equal(dv(t), "var(--accent-text)", t);
    assert.equal(dv("text-[var(--canvas)]"), "#FFFFFF");
    for (const t of ["bg-[var(--forest)]", "border-[var(--forest)]", "text-[var(--ink)]", "text-[var(--sage)]"]) assert.equal(dv(t), null, t);
  });
});

describe("ruleFor", () => {
  const css = (t: string) => {
    const r = rule(t);
    assert.ok(typeof r === "object", `${t}: ${String(r)}`);
    return r;
  };
  it("keys every rule to the dark scheme and skips paper islands", () => {
    assert.equal(css("bg-white").css, `${ROOT} .bg-white${NOT_PAPER} {\n  background-color: #1F2937;\n}`);
  });
  it("expresses states, group-hover, placeholders, divides and breakpoints", () => {
    assert.ok(css("hover:bg-gray-50").css.startsWith(`${ROOT} .hover\\:bg-gray-50:hover${NOT_PAPER} {`));
    assert.ok(css("group-hover:text-red-700").css.startsWith(`${ROOT} .group:hover .group-hover\\:text-red-700${NOT_PAPER} {`));
    assert.ok(css("placeholder:text-gray-400").css.startsWith(`${ROOT} .placeholder\\:text-gray-400${NOT_PAPER}::placeholder {`));
    assert.ok(css("divide-gray-200").css.startsWith(`${ROOT} .divide-gray-200${NOT_PAPER} > :not([hidden]) ~ :not([hidden]) {`));
    assert.equal(css("md:bg-white").media, 768);
    assert.ok(css("bg-[#F5F4F0]").css.startsWith(`${ROOT} .bg-\\[\\#F5F4F0\\]${NOT_PAPER}`));
  });
  it("re-states a variant class even when its colour needs no change, so a remapped base class cannot hide it", () => {
    assert.match(css("hover:bg-[var(--forest)]").css, /background-color: var\(--forest\);/);
    assert.match(css("hover:bg-emerald-600").css, /background-color: #059669;/);
  });
  it("needs no rule for a base class that already works, and refuses variants it cannot express", () => {
    assert.equal(rule("bg-emerald-600"), "keep");
    assert.equal(rule("peer-checked:bg-white"), "unsupported");
    assert.ok(typeof rule("aria-selected:bg-white") === "object" && typeof rule("before:bg-gray-200") === "object");
  });
});

describe("paper islands", () => {
  const src = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
  it("the invoice paper, the signature pad and a saved signature picture stay light (keep-light)", () => {
    assert.match(src("components", "invoices", "InvoicePreview.tsx"), /<article data-invoice-preview="" className="keep-light /);
    assert.match(src("components", "ui", "SignaturePad.tsx"), /<div className="keep-light relative rounded-lg border-2 border-dashed border-gray-300 bg-white">/);
    assert.match(src("components", "features", "SignatureImage.tsx"), /className="keep-light max-h-32/);
  });
  it("the landing page and the sample agency site stay light for a signed-in interpreter in dark mode", () => {
    assert.match(src("components", "marketing", "LandingPage.tsx"), /className="terp-landing keep-light"/);
    assert.match(src("app", "book", "page.tsx"), /data-site="evergreen" className=\{`keep-light /);
  });
});

describe("src/app/interpreter-dark.generated.css", () => {
  const file = readFileSync(join(process.cwd(), "src", "app", "interpreter-dark.generated.css"), "utf8").replace(/\r\n/g, "\n");
  const fresh = generateInterpreterDarkCss(process.cwd());

  it("is up to date with the source (run: npx tsx scripts/gen-interpreter-dark.mts)", () => assert.equal(file, fresh.css));

  it("skips no class that would glare or be unreadable in the dark scheme", () => {
    const harmful = fresh.skipped.filter((t) => dv(t) !== null);
    assert.deepEqual(harmful, []);
  });

  it("every rule is keyed to the dark scheme, so nothing reaches an agency login or a light page", () => {
    const selectors = Array.from(file.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g), (m) => m[1].trim()).filter((s) => !s.startsWith("@media"));
    assert.ok(selectors.length > 300);
    for (const s of selectors) assert.ok(s.startsWith(ROOT), s.slice(0, 80));
  });

  it("every colour it sets for text is at least 4.5:1 on the raised grey, and every surface it sets is dark", () => {
    for (const m of Array.from(file.matchAll(/\n\s*(color|background-color): ([^;]+);/g))) {
      const value = parseColor(m[2]);
      // Faded text (text-gray-400/20 and the like) is decoration by design; only solid text has to read.
      if (!value || value.a < 1) continue;
      if (m[1] === "color") assert.ok(contrast(m[2], DARK.raised) >= 4.5 || /^(#FFFFFF|#F3F4F6)$/.test(m[2]), `text ${m[2]}`);
    }
    for (const m of Array.from(file.matchAll(/(\.[^\s{]+)[^{]*\{\n\s*background-color: ([^;]+);/g))) {
      const value = parseColor(m[2]);
      if (!value || m[1].includes("hover")) continue;
      assert.ok(luminance(over(value, parseColor(DARK.card)!)) < 0.5, `${m[1]} ${m[2]}`);
    }
  });

  it("keeps paper islands light: the light tokens and each light accent are re-declared inside .keep-light", () => {
    const paper = file.slice(file.indexOf(`${ROOT} .keep-light {`));
    assert.match(paper, /color-scheme: light;/);
    assert.match(paper, /--canvas: #F9F8F4;/);
    assert.match(paper, /--ink: #0f172a;/);
    for (const a of ["ocean", "sage", "plum"]) assert.ok(file.includes(`${ROOT}[data-accent="${a}"] .keep-light {`), a);
  });
});
