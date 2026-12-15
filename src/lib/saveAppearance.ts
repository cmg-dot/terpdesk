import { z } from "zod";
import { db } from "@/db";
import { userPreferences } from "@/db/schema";
import { requireRole } from "@/lib/auth/guards";
import { MODES, formatAppearance } from "@/lib/appearance";
import type { Appearance } from "@/lib/appearance";

export type SaveAppearanceResult<A extends string> = { success: true; appearance: Appearance<A> } | { success: false; error: string };

/**
 * SERVER ONLY (called by the setInterpreterAppearance / setAgencyAppearance actions). Saves the signed-in login's accent and mode as
 * "accent.mode" in its user_preferences row. The row always comes from the session, never from the request; only `role`'s own accents
 * and the three modes are accepted. The caller then refreshes its session (`update()`), which re-reads the value into the token.
 */
export async function saveAppearance<A extends string>(role: "agency" | "interpreter", accents: readonly [A, ...A[]], input: unknown): Promise<SaveAppearanceResult<A>> {
  let userId: string;
  try {
    userId = (await requireRole(role)).user.id;
  } catch {
    return { success: false, error: role === "agency" ? "You need to be signed in as agency staff to change how terpDESK looks." : "You need to be signed in as an interpreter to change how terpDESK looks." };
  }

  const parsed = z.object({ accent: z.enum(accents), mode: z.enum(MODES) }).strict().safeParse(input);
  if (!parsed.success) return { success: false, error: "That appearance isn't available." };
  const appearance = parsed.data as Appearance<A>;
  const theme = formatAppearance(appearance);

  try {
    await db
      .insert(userPreferences)
      .values({ userId, theme })
      .onConflictDoUpdate({ target: userPreferences.userId, set: { theme, updatedAt: new Date() } });
    return { success: true, appearance };
  } catch {
    return { success: false, error: "Your appearance couldn't be saved. Try again in a moment." };
  }
}
