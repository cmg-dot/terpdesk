import { darkValue, lightValue, parseColorClass } from "@/lib/darkScheme/remap";
import type { ColorClass, Prop } from "@/lib/darkScheme/remap";

/**
 * Builds src/app/interpreter-dark.generated.css: every colour class the source uses, re-pointed for a login in the dark scheme
 * (remap.ts), plus the token reset that keeps "paper" islands (.keep-light: the invoice paper, the signature pad) light. Every rule
 * is keyed to :root[data-scheme="dark"], which only a signed-in page in dark mode gets (either role), so light pages are untouched.
 */

export const ROOT = ':root[data-scheme="dark"]';
/** Never re-pointed: a paper island and everything inside it. */
export const NOT_PAPER = ":not(.keep-light, .keep-light *)";

/** Every candidate colour class in a source text (class lists, class maps in .ts files), deduplicated and sorted. */
export function collectColorClasses(sources: readonly string[]): string[] {
  const found = new Set<string>();
  for (const text of sources) {
    const re = /(?<![\w\-:[\]/.!])((?:[a-z0-9-]+:)*(?:bg|text|border(?:-[tblrxy])?|ring|divide|outline|decoration|placeholder|fill|stroke|from|via|to)-(?:\[[^\]\s]+\]|[a-z0-9]+(?:-[a-z0-9]+)*)(?:\/(?:\d{1,3}|\[[^\]\s]+\]))?)(?![\w\-[])/g;
    for (const m of Array.from(text.matchAll(re))) if (parseColorClass(m[1])) found.add(m[1]);
  }
  return Array.from(found).sort();
}

const STATES: Record<string, string> = {
  hover: ":hover", focus: ":focus", "focus-visible": ":focus-visible", "focus-within": ":focus-within", active: ":active",
  disabled: ":disabled", checked: ":checked", first: ":first-child", last: ":last-child", odd: ":nth-child(odd)", even: ":nth-child(even)",
  "placeholder-shown": ":placeholder-shown",
  // Tailwind's boolean aria variants.
  ...Object.fromEntries(["busy", "checked", "disabled", "expanded", "hidden", "pressed", "readonly", "required", "selected"].map((a) => [`aria-${a}`, `[aria-${a}="true"]`])),
};
const GROUPS: Record<string, string> = { "group-hover": ".group:hover ", "group-focus": ".group:focus ", "group-focus-visible": ".group:focus-visible ", "group-focus-within": ".group:focus-within " };
/** Pseudo-elements; `marker:` styles the list items' markers inside the element, as Tailwind's does. */
const PSEUDO_ELEMENTS: Record<string, string> = { placeholder: "::placeholder", before: "::before", after: "::after", marker: " *::marker" };
const MEDIA: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 };
const PROP_ORDER: Prop[] = ["bg", "from", "via", "to", "text", "placeholder", "decoration", "fill", "stroke", "border", "border-x", "border-y", "border-t", "border-r", "border-b", "border-l", "divide", "outline", "ring"];

const esc = (token: string): string => token.replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);

const transparent = (css: string): string => (css.startsWith("var(") ? "transparent" : css.replace(/^#([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/, (_, r, g, b) => `rgb(${parseInt(r, 16)} ${parseInt(g, 16)} ${parseInt(b, 16)} / 0)`).replace(/\/ [\d.]+\)$/, "/ 0)"));

function declarations(prop: Prop, value: string): string {
  switch (prop) {
    case "bg": return `background-color: ${value}`;
    case "text": case "placeholder": return `color: ${value}`;
    case "decoration": return `text-decoration-color: ${value}`;
    case "fill": return `fill: ${value}`;
    case "stroke": return `stroke: ${value}`;
    case "border": case "divide": return `border-color: ${value}`;
    case "border-t": return `border-top-color: ${value}`;
    case "border-b": return `border-bottom-color: ${value}`;
    case "border-l": return `border-left-color: ${value}`;
    case "border-r": return `border-right-color: ${value}`;
    case "border-x": return `border-left-color: ${value}; border-right-color: ${value}`;
    case "border-y": return `border-top-color: ${value}; border-bottom-color: ${value}`;
    case "outline": return `outline-color: ${value}`;
    case "ring": return `--tw-ring-color: ${value}`;
    case "from": return `--tw-gradient-from: ${value} var(--tw-gradient-from-position); --tw-gradient-to: ${transparent(value)} var(--tw-gradient-to-position); --tw-gradient-stops: var(--tw-gradient-from), var(--tw-gradient-to)`;
    case "via": return `--tw-gradient-to: ${transparent(value)} var(--tw-gradient-to-position); --tw-gradient-stops: var(--tw-gradient-from), ${value} var(--tw-gradient-via-position), var(--tw-gradient-to)`;
    case "to": return `--tw-gradient-to: ${value} var(--tw-gradient-to-position)`;
  }
}

interface Rule {
  media: number;
  rank: number;
  token: string;
  css: string;
}

/** The rule for one class, or why there is none: "keep" (its light value already works) or "unsupported" (a variant this file cannot express). */
export function ruleFor(cls: ColorClass): Rule | "keep" | "unsupported" {
  let media = 0;
  let group = "";
  let states = "";
  let pseudoElement = "";
  for (const v of cls.variants) {
    if (v in MEDIA && media === 0) media = MEDIA[v];
    else if (v in STATES) states += STATES[v];
    else if (v in GROUPS && !group) group = GROUPS[v];
    else if (v in PSEUDO_ELEMENTS && !pseudoElement) pseudoElement = PSEUDO_ELEMENTS[v];
    else return "unsupported";
  }
  if (cls.prop === "placeholder") pseudoElement = "::placeholder";
  const mapped = darkValue(cls);
  // A base class that needs no change gets no rule. A variant class always gets one, so a remapped base class cannot out-rank it.
  if (mapped === null && cls.variants.length === 0) return "keep";
  if (mapped === null && (cls.prop === "from" || cls.prop === "via" || cls.prop === "to")) return "keep";
  const value = mapped ?? lightValue(cls);
  const divide = cls.prop === "divide" ? " > :not([hidden]) ~ :not([hidden])" : "";
  const selector = `${ROOT} ${group}.${esc(cls.token)}${states}${NOT_PAPER}${pseudoElement}${divide}`;
  const rank = (states || group || pseudoElement ? 100 : 0) + PROP_ORDER.indexOf(cls.prop);
  return { media, rank, token: cls.token, css: `${selector} {\n  ${declarations(cls.prop, value)};\n}` };
}

/** The `.keep-light` token resets: the light palette (and the interpreter's light accent) re-declared inside a paper island. */
export function paperResetCss(rootTokens: ReadonlyMap<string, string>, lightAccents: ReadonlyMap<string, ReadonlyMap<string, string>>): string {
  const body = (tokens: ReadonlyMap<string, string>) => Array.from(tokens.entries(), ([k, v]) => `  ${k}: ${v};`).join("\n");
  const blocks = [`${ROOT} .keep-light {\n  color-scheme: light;\n${body(rootTokens)}\n  color: var(--foreground);\n}`];
  for (const [accent, tokens] of Array.from(lightAccents.entries())) blocks.push(`${ROOT}[data-accent="${accent}"] .keep-light {\n${body(tokens)}\n}`);
  return blocks.join("\n\n");
}

export const GENERATED_HEADER = `/*
 * GENERATED by scripts/gen-interpreter-dark.mts from the colour classes in src/ (lib/darkScheme). Do not edit by hand: run
 *   npx tsx scripts/gen-interpreter-dark.mts
 * tests/darkScheme/darkRemap.test.ts fails while this file is out of date with the source.
 */`;

/** The whole generated stylesheet, and the classes it could not express (reported by the generator, checked by the tests). */
export function buildInterpreterDarkCss(input: { classes: readonly string[]; rootTokens: ReadonlyMap<string, string>; lightAccents: ReadonlyMap<string, ReadonlyMap<string, string>> }): { css: string; skipped: string[] } {
  const rules: Rule[] = [];
  const skipped: string[] = [];
  for (const token of input.classes) {
    const cls = parseColorClass(token);
    if (!cls) continue;
    const rule = ruleFor(cls);
    if (rule === "unsupported") skipped.push(token);
    else if (rule !== "keep") rules.push(rule);
  }
  rules.sort((a, b) => a.media - b.media || a.rank - b.rank || a.token.localeCompare(b.token));
  const plain = rules.filter((r) => r.media === 0).map((r) => r.css);
  const media = Array.from(new Set(rules.filter((r) => r.media > 0).map((r) => r.media))).map(
    (px) => `@media (min-width: ${px}px) {\n${rules.filter((r) => r.media === px).map((r) => r.css.replace(/^/gm, "  ")).join("\n")}\n}`,
  );
  const css = [GENERATED_HEADER, paperResetCss(input.rootTokens, input.lightAccents), ...plain, ...media].join("\n\n") + "\n";
  return { css, skipped };
}

/** The custom properties of one `selector { ... }` block of a stylesheet, in order. */
export function tokensOf(css: string, selector: string): Map<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`${selector} block not found`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return new Map(Array.from(body.matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm), (m) => [m[1], m[2].trim()] as [string, string]));
}
