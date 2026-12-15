import { formatAppearance, parseAgencyAppearance, parseInterpreterAppearance } from "@/lib/appearance";
import type { AppearanceValue } from "@/lib/appearance";

/**
 * The theme a session carries, narrowed by role (lib/appearance.ts holds the accents and modes). The sign-in token, the root layout
 * and the Settings pages all read the same value. Signed-out pages are the :root palette ("default").
 */

export const DEFAULT_THEME = "default";

/** What the session carries: a login's appearance in its stored form ("asl.dark"), or "default" when there is no login. */
export type WorkspaceTheme = AppearanceValue | typeof DEFAULT_THEME;

/** The saved value, narrowed by role: each role reads only its own accents (legacy values upgraded); anyone else is the default. */
export const themeForRole = (role: string | undefined, saved: string | undefined): WorkspaceTheme =>
  role === "agency"
    ? (formatAppearance(parseAgencyAppearance(saved)) as AppearanceValue)
    : role === "interpreter"
      ? (formatAppearance(parseInterpreterAppearance(saved)) as AppearanceValue)
      : DEFAULT_THEME;
