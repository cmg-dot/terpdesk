import { eq } from "drizzle-orm";
import { db } from "@/db";
import { userPreferences } from "@/db/schema";
import { DEFAULT_THEME } from "@/lib/theme";

/**
 * The theme saved for a login, as stored: an agency theme or an interpreter accent (themeForRole narrows it by role). No saved
 * choice is the default theme. Returns undefined when the lookup fails (for instance before 0006_user_preferences.sql is
 * applied), so the sign-in token retries on a later request instead of caching a guess.
 */
export async function readSavedTheme(userId: string): Promise<string | undefined> {
  try {
    const [row] = await db.select({ theme: userPreferences.theme }).from(userPreferences).where(eq(userPreferences.userId, userId)).limit(1);
    return row?.theme ?? DEFAULT_THEME;
  } catch {
    return undefined;
  }
}
