/**
 * A login's appearance: a brand accent and a mode (light, dark, or system = follow the device). Saved in user_preferences.theme as
 * "accent.mode" (e.g. "ocean.system"), carried in the sign-in token, and written onto <html> by the root layout as data-accent and
 * data-mode; the <head> script (lib/schemeScript.ts) turns the mode into data-scheme before the first paint. Each role has its own
 * accents: ASL Professionals is an agency's branding and never offered to interpreters; Plum is interpreter-only. The colours live in
 * src/app/themes.css (ASL Professionals), interpreter-scheme.css and the generated interpreter-dark.generated.css. Pure and shared.
 */

export const MODES = ["light", "dark", "system"] as const;
export type Mode = (typeof MODES)[number];

export const INTERPRETER_ACCENTS = ["teal", "ocean", "sage", "plum"] as const;
export type InterpreterAccent = (typeof INTERPRETER_ACCENTS)[number];
export const AGENCY_ACCENTS = ["asl", "default", "ocean", "sage"] as const;
export type AgencyAccent = (typeof AGENCY_ACCENTS)[number];

export interface Appearance<A extends string = string> {
  accent: A;
  mode: Mode;
}
export type InterpreterAppearance = Appearance<InterpreterAccent>;
export type AgencyAppearance = Appearance<AgencyAccent>;
export type AppearanceValue = `${InterpreterAccent | AgencyAccent}.${Mode}`;

export interface AccentOption<A extends string = string> {
  id: A;
  label: string;
  swatch: string;
}

/**
 * Reads "accent.mode" for one role's accents. `legacy` maps the single ids saved before modes existed (no migration); anything else is
 * `fallback`.
 */
function parser<A extends string>(accents: readonly A[], legacy: Record<string, Appearance<A>>, fallback: Appearance<A>) {
  return (value: unknown): Appearance<A> => {
    if (typeof value !== "string") return fallback;
    if (Object.prototype.hasOwnProperty.call(legacy, value)) return legacy[value];
    const [accent, mode, ...rest] = value.split(".");
    const ok = rest.length === 0 && (accents as readonly string[]).includes(accent) && (MODES as readonly string[]).includes(mode);
    return ok ? { accent: accent as A, mode: mode as Mode } : fallback;
  };
}

/** Interpreter accents saved in phase 1 (a single id) keep their accent, in light mode. */
export const parseInterpreterAppearance = parser<InterpreterAccent>(
  INTERPRETER_ACCENTS,
  { default: { accent: "teal", mode: "light" }, slate: { accent: "ocean", mode: "light" }, sage: { accent: "sage", mode: "light" }, plum: { accent: "plum", mode: "light" } },
  { accent: "teal", mode: "light" },
);

/** The agency themes saved before modes existed: the old Dark Mode is Forest Teal in dark; the retired Ocean Blue becomes Ocean Slate. */
export const parseAgencyAppearance = parser<AgencyAccent>(
  AGENCY_ACCENTS,
  { asl_professionals: { accent: "asl", mode: "light" }, default: { accent: "default", mode: "light" }, ocean: { accent: "ocean", mode: "light" }, dark: { accent: "default", mode: "dark" } },
  { accent: "default", mode: "light" },
);

export const formatAppearance = ({ accent, mode }: Appearance): string => `${accent}.${mode}`;

export const INTERPRETER_ACCENT_OPTIONS: readonly AccentOption<InterpreterAccent>[] = [
  { id: "teal", label: "Forest Teal", swatch: "#0B3B32" },
  { id: "ocean", label: "Ocean Slate", swatch: "#1F3A5F" },
  { id: "sage", label: "Warm Sage", swatch: "#3D5A45" },
  { id: "plum", label: "Plum", swatch: "#5B3256" },
];

export const AGENCY_ACCENT_OPTIONS: readonly AccentOption<AgencyAccent>[] = [
  { id: "asl", label: "ASL Professionals", swatch: "#4A2E4B" },
  { id: "default", label: "Forest Teal", swatch: "#0B3B32" },
  { id: "ocean", label: "Ocean Slate", swatch: "#1F3A5F" },
  { id: "sage", label: "Warm Sage", swatch: "#3D5A45" },
];

export const MODE_OPTIONS: readonly { id: Mode; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "System" },
];

/**
 * The attributes the root layout puts on <html>. Interpreters: the neutral data-theme (no agency block can apply) plus data-accent and
 * data-mode. Agency staff: the same, except ASL Professionals keeps data-theme="asl_professionals" (its palette and the sidebar logo
 * swap in themes.css). Signed out: data-theme only. data-scheme is never rendered here: the head script owns it, so a re-render after a
 * save cannot remove what the script set.
 */
export function htmlThemeAttributes(role: string | undefined, theme: string): Record<string, string> {
  if (role === "interpreter") {
    const { accent, mode } = parseInterpreterAppearance(theme);
    return { "data-theme": "default", "data-accent": accent, "data-mode": mode };
  }
  if (role === "agency") {
    const { accent, mode } = parseAgencyAppearance(theme);
    return { "data-theme": accent === "asl" ? "asl_professionals" : "default", "data-accent": accent, "data-mode": mode };
  }
  return { "data-theme": theme };
}
