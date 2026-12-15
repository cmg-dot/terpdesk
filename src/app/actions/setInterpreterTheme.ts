"use server";

import { z } from "zod";
import { db } from "@/db";
import { userPreferences } from "@/db/schema";
import { requireRole } from "@/lib/auth/guards";
import { INTERPRETER_ACCENT_IDS } from "@/lib/theme";
import type { InterpreterAccentId } from "@/lib/theme";

const schema = z.object({ theme: z.enum(INTERPRETER_ACCENT_IDS) });

export type SetInterpreterThemeResult = { success: true; theme: InterpreterAccentId } | { success: false; error: string };

/**
 * Saves the brand accent for the signed-in interpreter (the same user_preferences row agency staff keep their theme in). The row
 * always comes from the session, never from the request; only the four accents are accepted. The caller then refreshes its session
 * (`update()`), which re-reads the saved value into the sign-in token.
 */
export async function setInterpreterTheme(input: z.input<typeof schema>): Promise<SetInterpreterThemeResult> {
  let userId: string;
  try {
    userId = (await requireRole("interpreter")).user.id;
  } catch {
    return { success: false, error: "You need to be signed in as an interpreter to change the accent." };
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: "That accent isn't available." };
  const { theme } = parsed.data;

  try {
    await db
      .insert(userPreferences)
      .values({ userId, theme })
      .onConflictDoUpdate({ target: userPreferences.userId, set: { theme, updatedAt: new Date() } });
    return { success: true, theme };
  } catch {
    return { success: false, error: "The accent couldn't be saved. Try again in a moment." };
  }
}
