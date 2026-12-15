/**
 * An interpreter's appearance: a brand accent and a mode (light, dark, or system = follow the device). Saved in
 * user_preferences.theme as "accent.mode" (e.g. "ocean.system"), carried in the sign-in token, and written onto <html> by the root
 * layout as data-accent and data-mode; the <head> script (lib/schemeScript.ts) turns the mode into data-scheme before the first paint.
 * The colours live in src/app/interpreter-scheme.css and the generated interpreter-dark.generated.css. Pure and shared.
 */

export const INTERPRETER_ACCENTS = ["teal", "ocean", "sage", "plum"] as const;
export type InterpreterAccent = (typeof INTERPRETER_ACCENTS)[number];
export const INTERPRETER_MODES = ["light", "dark", "system"] as const;
export type InterpreterMode = (typeof INTERPRETER_MODES)[number];

export interface InterpreterAppearance {
  accent: InterpreterAccent;
  mode: InterpreterMode;
}
export type InterpreterAppearanceValue = `${InterpreterAccent}.${InterpreterMode}`;

export const DEFAULT_INTERPRETER_APPEARANCE: InterpreterAppearance = { accent: "teal", mode: "light" };

/** Accents saved before modes existed (2026-12-16, a single id): they keep their accent, in light mode. */
const LEGACY: Record<string, InterpreterAccent> = { default: "teal", slate: "ocean", sage: "sage", plum: "plum" };

const isAccent = (v: string): v is InterpreterAccent => (INTERPRETER_ACCENTS as readonly string[]).includes(v);
const isMode = (v: string): v is InterpreterMode => (INTERPRETER_MODES as readonly string[]).includes(v);

/** A stored or untrusted value, read as an appearance; anything unknown is Forest Teal in light mode. */
export function parseInterpreterAppearance(value: unknown): InterpreterAppearance {
  if (typeof value !== "string") return DEFAULT_INTERPRETER_APPEARANCE;
  if (Object.prototype.hasOwnProperty.call(LEGACY, value)) return { accent: LEGACY[value], mode: "light" };
  const [accent, mode, ...rest] = value.split(".");
  return rest.length === 0 && accent !== undefined && mode !== undefined && isAccent(accent) && isMode(mode) ? { accent, mode } : DEFAULT_INTERPRETER_APPEARANCE;
}

export const formatInterpreterAppearance = ({ accent, mode }: InterpreterAppearance): InterpreterAppearanceValue => `${accent}.${mode}`;

export const INTERPRETER_ACCENT_OPTIONS: readonly { id: InterpreterAccent; label: string; swatch: string }[] = [
  { id: "teal", label: "Forest Teal", swatch: "#0B3B32" },
  { id: "ocean", label: "Ocean Slate", swatch: "#1F3A5F" },
  { id: "sage", label: "Warm Sage", swatch: "#3D5A45" },
  { id: "plum", label: "Plum", swatch: "#5B3256" },
];

export const INTERPRETER_MODE_OPTIONS: readonly { id: InterpreterMode; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "system", label: "System" },
];

/**
 * The attributes the root layout puts on <html>. Agency staff and signed-out pages: data-theme only, as before. Interpreters: the
 * neutral data-theme (so no agency theme block can apply) plus data-accent and data-mode. data-scheme is never rendered here: the
 * head script owns it, so a re-render after a save cannot remove what the script set.
 */
export function htmlThemeAttributes(role: string | undefined, theme: string): Record<string, string> {
  if (role !== "interpreter") return { "data-theme": theme };
  const { accent, mode } = parseInterpreterAppearance(theme);
  return { "data-theme": "default", "data-accent": accent, "data-mode": mode };
}
