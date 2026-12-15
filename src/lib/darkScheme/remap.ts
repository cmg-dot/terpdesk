import colors from "tailwindcss/colors";
import { chroma, contrast, formatColor, fromHsl, luminance, over, parseColor, toHsl } from "@/lib/darkScheme/color";
import type { Rgba } from "@/lib/darkScheme/color";

/**
 * One Tailwind colour class, read and given its dark-scheme value. The components are written for a light page (bg-white cards,
 * pale status chips, slate text), so for an interpreter in dark mode each class is re-pointed here instead of adding a dark:
 * variant to thousands of class lists. Pale surfaces become dark (a neutral ladder, or the hue as a soft tint); text too dark to
 * read on a dark card is lifted until it is at least 4.5:1; light borders become dark hairlines. Solid colours (white text on
 * emerald-600) are already fine and are left alone.
 */

/** The dark surfaces every remapped colour is measured against. */
export const DARK = { canvas: "#111827", card: "#1F2937", inset: "#263241", raised: "#374151", high: "#4B5563" } as const;

const PALETTE = colors as unknown as Record<string, Record<string, string> | string>;
const HUES = ["slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "lime", "green", "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose"];
const NEUTRAL_HUES = new Set(["slate", "gray", "zinc", "neutral", "stone", "white", "black"]);

export type Prop = "bg" | "text" | "border" | "border-t" | "border-b" | "border-l" | "border-r" | "border-x" | "border-y" | "ring" | "divide" | "outline" | "decoration" | "placeholder" | "fill" | "stroke" | "from" | "via" | "to";
type Role = "surface" | "text" | "line";
const ROLE: Record<Prop, Role> = {
  bg: "surface", from: "surface", via: "surface", to: "surface",
  text: "text", decoration: "text", placeholder: "text", fill: "text", stroke: "text",
  border: "line", "border-t": "line", "border-b": "line", "border-l": "line", "border-r": "line", "border-x": "line", "border-y": "line", ring: "line", divide: "line", outline: "line",
};

export type ClassValue = { kind: "rgb"; color: Rgba; neutral: boolean } | { kind: "var"; name: string } | { kind: "raw"; css: string };
export interface ColorClass {
  token: string;
  variants: string[];
  prop: Prop;
  value: ClassValue;
}

const PROPS = "bg|text|border(?:-[tblrxy])?|ring|divide|outline|decoration|placeholder|fill|stroke|from|via|to";
const CLASS_RE = new RegExp(`^((?:[a-z0-9-]+:)*)(${PROPS})-(white|black|(?:${HUES.join("|")})-(?:50|[1-9]00|950)|\\[[^\\]\\s]+\\])(?:/(\\d{1,3}|\\[(?:0?\\.\\d+|1)\\]))?$`);

const alphaOf = (raw: string | undefined): number => (raw === undefined ? 1 : raw.startsWith("[") ? Number(raw.slice(1, -1)) : Number(raw) / 100);

/** A colour class, or null for anything that is not one (text-[13px], border-2, a class with an arbitrary variant). */
export function parseColorClass(token: string): ColorClass | null {
  const m = CLASS_RE.exec(token);
  if (!m) return null;
  const variants = m[1] ? m[1].slice(0, -1).split(":") : [];
  const prop = m[2] as Prop;
  const name = m[3];
  const alpha = alphaOf(m[4]);
  if (name.startsWith("[")) {
    const inner = name.slice(1, -1).replace(/_/g, " ");
    const cssVar = /^var\((--[\w-]+)\)$/.exec(inner);
    if (cssVar) return { token, variants, prop, value: { kind: "var", name: cssVar[1] } };
    const color = /^#/.test(inner) ? parseColor(inner) : null;
    if (color) return { token, variants, prop, value: { kind: "rgb", color: { ...color, a: color.a * alpha }, neutral: chroma(color) < 0.06 } };
    if (/^(rgb|hsl)a?\(/.test(inner)) return { token, variants, prop, value: { kind: "raw", css: inner } };
    return null;
  }
  const [family, shade] = name.split("-");
  const hexValue = shade ? (PALETTE[family] as Record<string, string>)[shade] : (PALETTE[family] as string);
  const color = parseColor(hexValue);
  if (!color) return null;
  return { token, variants, prop, value: { kind: "rgb", color: { ...color, a: alpha }, neutral: NEUTRAL_HUES.has(family) } };
}

const hex = (s: string): Rgba => parseColor(s) as Rgba;

/** Brand tokens written as text: in the dark scheme the brand colour itself is a button fill, so text takes its light tint. */
const BRAND_TEXT_VARS = new Set(["--forest", "--forest-hover", "--forest-soft", "--forest-bright", "--forest-bright-hover", "--forest-deep", "--pill", "--sidebar"]);

function surface(c: Rgba, neutral: boolean): Rgba | null {
  const L = luminance(c);
  if (L < 0.5) return null;
  if (neutral) return { ...hex(L >= 0.97 ? DARK.card : L >= 0.85 ? DARK.inset : L >= 0.7 ? DARK.raised : DARK.high), a: c.a };
  const { h, s } = toHsl(c);
  return fromHsl(h, Math.min(s, 0.75), 0.5, (L >= 0.9 ? 0.14 : L >= 0.75 ? 0.2 : 0.28) * c.a);
}

/** The lightest dark surface a remapped text colour can sit on: the raised grey, or its own hue's strongest tint over it. */
function worstBackgrounds(h: number, s: number): Rgba[] {
  const raised = hex(DARK.raised);
  return [raised, over(fromHsl(h, Math.min(s, 0.75), 0.5, 0.28), raised)];
}

function text(c: Rgba, neutral: boolean): Rgba | null {
  if (contrast(c, DARK.raised) >= 4.5) return null;
  const L = luminance(c);
  if (neutral) return { ...hex(L < 0.04 ? "#F3F4F6" : L < 0.1 ? "#D1D5DB" : "#AEB6C2"), a: c.a };
  const { h, s } = toHsl(c);
  const sat = Math.min(s, 0.85);
  const backs = worstBackgrounds(h, s);
  for (let l = 0.55; l <= 0.97; l += 0.01) {
    const candidate = fromHsl(h, sat, l);
    if (backs.every((b) => contrast(candidate, b) >= 4.5)) return { ...candidate, a: c.a };
  }
  return { ...hex("#F3F4F6"), a: c.a };
}

function line(c: Rgba, neutral: boolean): Rgba | null {
  const L = luminance(c);
  if (L < 0.45) return null;
  if (neutral) return { ...hex(L >= 0.7 ? DARK.raised : DARK.high), a: c.a };
  const { h, s } = toHsl(c);
  return fromHsl(h, Math.min(s, 0.7), 0.5, 0.4 * c.a);
}

/** The class's dark-scheme value as CSS, or null when its light value already works on a dark page. */
export function darkValue(cls: ColorClass): string | null {
  const role = ROLE[cls.prop];
  const v = cls.value;
  if (v.kind === "var") {
    if (role !== "text") return null;
    if (BRAND_TEXT_VARS.has(v.name)) return "var(--accent-text)";
    if (v.name === "--canvas") return "#FFFFFF";
    return null;
  }
  if (v.kind === "raw") return null;
  const mapped = role === "surface" ? surface(v.color, v.neutral) : role === "text" ? text(v.color, v.neutral) : line(v.color, v.neutral);
  return mapped ? formatColor(mapped) : null;
}

/** The class's own light value as CSS (re-stated for variant classes, which a remapped base class would otherwise out-rank). */
export function lightValue(cls: ColorClass): string {
  const v = cls.value;
  return v.kind === "var" ? `var(${v.name})` : v.kind === "raw" ? v.css : formatColor(v.color);
}
