"use server";

import { z } from "zod";
import { db } from "@/db";
import { userPreferences } from "@/db/schema";
import { requireRole } from "@/lib/auth/guards";
import { INTERPRETER_ACCENTS, INTERPRETER_MODES, formatInterpreterAppearance } from "@/lib/interpreterAppearance";
import type { InterpreterAppearance } from "@/lib/interpreterAppearance";

const schema = z.object({ accent: z.enum(INTERPRETER_ACCENTS), mode: z.enum(INTERPRETER_MODES) }).strict();

export type SetInterpreterAppearanceResult = { success: true; appearance: InterpreterAppearance } | { success: false; error: string };

/**
 * Saves the signed-in interpreter's accent and mode as "accent.mode" (the same user_preferences row agency staff keep their theme in).
 * The row always comes from the session, never from the request; only the four accents and three modes are accepted. The caller then
 * refreshes its session (`update()`), which re-reads the saved value into the sign-in token.
 */
export async function setInterpreterAppearance(input: unknown): Promise<SetInterpreterAppearanceResult> {
  let userId: string;
  try {
    userId = (await requireRole("interpreter")).user.id;
  } catch {
    return { success: false, error: "You need to be signed in as an interpreter to change how terpDESK looks." };
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: "That appearance isn't available." };
  const appearance = parsed.data;
  const theme = formatInterpreterAppearance(appearance);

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
