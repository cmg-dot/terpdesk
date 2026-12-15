/**
 * The workspace themes an agency login can pick in Settings → Appearance (interpreter accents are further down). Pure and shared: the picker, the Settings action,
 * the sign-in token and the root layout all read the same list. The colours themselves live in globals.css, keyed by
 * `<html data-theme="...">`; "default" has no attribute value of its own (it is the :root palette).
 */

export const THEME_IDS = ["asl_professionals", "default", "ocean", "dark"] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME: ThemeId = "default";

export const isThemeId = (value: unknown): value is ThemeId => typeof value === "string" && (THEME_IDS as readonly string[]).includes(value);

/** A stored or untrusted value, narrowed to a theme (anything unknown is the default). */
export const toThemeId = (value: unknown): ThemeId => (isThemeId(value) ? value : DEFAULT_THEME);

export interface ThemeOption {
  id: ThemeId;
  label: string;
  /** Preview swatch: the sidebar colour, then the page colour (the same pair the card shows). */
  sidebar: string;
  page: string;
  /** Optional accent stripe on the swatch. */
  accent?: string;
}

export const THEME_OPTIONS: readonly ThemeOption[] = [
  { id: "asl_professionals", label: "ASL Professionals", sidebar: "#4A2E4B", page: "#F9F6F0", accent: "#D4AF37" },
  { id: "default", label: "Agency Default", sidebar: "#0B3B32", page: "#F9F8F4" },
  { id: "ocean", label: "Ocean Blue", sidebar: "#1E3A8A", page: "#F8FAFC" },
  { id: "dark", label: "Dark Mode", sidebar: "#1F2937", page: "#111827" },
];

/**
 * The brand accents an interpreter can pick on /interpreter-settings (light only for now). Their own ids, so an interpreter never
 * gets an agency theme (ASL Professionals is an agency's branding) and an agency login never gets an accent. "default" is
 * Forest Teal, the :root palette; the others are blocks in themes.css.
 */
export const INTERPRETER_ACCENT_IDS = ["default", "slate", "sage", "plum"] as const;
export type InterpreterAccentId = (typeof INTERPRETER_ACCENT_IDS)[number];

export const toInterpreterAccent = (value: unknown): InterpreterAccentId =>
  typeof value === "string" && (INTERPRETER_ACCENT_IDS as readonly string[]).includes(value) ? (value as InterpreterAccentId) : DEFAULT_THEME;

export const INTERPRETER_ACCENT_OPTIONS: readonly { id: InterpreterAccentId; label: string; swatch: string }[] = [
  { id: "default", label: "Forest Teal", swatch: "#0B3B32" },
  { id: "slate", label: "Ocean Slate", swatch: "#1F3A5F" },
  { id: "sage", label: "Warm Sage", swatch: "#3D5A45" },
  { id: "plum", label: "Plum", swatch: "#5B3256" },
];

/** What `<html data-theme>` can hold. */
export type WorkspaceTheme = ThemeId | InterpreterAccentId;

/** The saved value, narrowed by role: agency staff get an agency theme, interpreters an accent, anyone else the default. */
export const themeForRole = (role: string | undefined, saved: string | undefined): WorkspaceTheme =>
  role === "agency" ? toThemeId(saved) : role === "interpreter" ? toInterpreterAccent(saved) : DEFAULT_THEME;
