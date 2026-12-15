/**
 * Colour arithmetic for the interpreter dark scheme: parsing the colour forms the CSS and the Tailwind classes use, WCAG 2 luminance
 * and contrast, HSL round trips and alpha compositing. Pure; shared by the generator (scripts/gen-interpreter-dark.mts) and the tests.
 */

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** 0 to 1. */
  a: number;
}

/** "#abc", "#aabbcc", "#aabbccdd", "rgb(1 2 3)", "rgb(1 2 3 / 0.5)", "rgb(1, 2, 3)" or a bare "1 2 3" triplet; null for anything else. */
export function parseColor(input: string): Rgba | null {
  const s = input.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s);
  if (hex) {
    const h = hex[1].length === 3 ? hex[1].replace(/./g, (c) => c + c) : hex[1];
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? Math.round((n(6) / 255) * 1000) / 1000 : 1 };
  }
  const fn = /^(?:rgba?\()?\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[/,]\s*([\d.]+%?))?\s*\)?$/.exec(s);
  if (!fn || (s.includes("(") !== s.endsWith(")"))) return null;
  const alpha = fn[4] === undefined ? 1 : fn[4].endsWith("%") ? Number(fn[4].slice(0, -1)) / 100 : Number(fn[4]);
  return { r: Number(fn[1]), g: Number(fn[2]), b: Number(fn[3]), a: alpha };
}

const channel = (c: number): number => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

/** WCAG relative luminance, ignoring alpha. */
export const luminance = ({ r, g, b }: Rgba): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

const asRgba = (c: Rgba | string): Rgba => (typeof c === "string" ? parseColor(c) ?? (() => { throw new Error(`not a colour: ${c}`); })() : c);

/** WCAG contrast ratio of two opaque colours (a translucent foreground is first laid over the background). */
export function contrast(fg: Rgba | string, bg: Rgba | string): number {
  const back = asRgba(bg);
  const front = over(asRgba(fg), back);
  const [hi, lo] = [luminance(front), luminance(back)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** `top` painted over an opaque `bottom`. */
export function over(top: Rgba, bottom: Rgba): Rgba {
  const mix = (t: number, b: number) => Math.round(t * top.a + b * (1 - top.a));
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

/** How far from grey a colour is (0 grey, 1 fully saturated), measured on the 0-255 channels so near-white tints count as grey. */
export const chroma = ({ r, g, b }: Rgba): number => (Math.max(r, g, b) - Math.min(r, g, b)) / 255;

export function toHsl({ r, g, b }: Rgba): { h: number; s: number; l: number } {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === R ? ((G - B) / d + (G < B ? 6 : 0)) * 60 : max === G ? ((B - R) / d + 2) * 60 : ((R - G) / d + 4) * 60;
  return { h, s, l };
}

export function fromHsl(h: number, s: number, l: number, a = 1): Rgba {
  const k = (n: number) => (n + h / 30) % 12;
  const amp = s * Math.min(l, 1 - l);
  const f = (n: number) => Math.round(255 * (l - amp * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return { r: f(0), g: f(8), b: f(4), a };
}

const hex2 = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();

/** "#RRGGBB" when opaque, else "rgb(r g b / a)" (alpha to three places). */
export function formatColor(c: Rgba): string {
  if (c.a >= 1) return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  return `rgb(${c.r} ${c.g} ${c.b} / ${Math.round(c.a * 1000) / 1000})`;
}
