"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { DEFAULT_THEME } from "@/lib/theme";
import type { WorkspaceTheme } from "@/lib/theme";

/** Paints a theme right away (the same attribute the root layout sets), so the click is felt before the save returns. */
const paint = (theme: WorkspaceTheme) => {
  document.documentElement.dataset.theme = theme;
};

type Save<T extends WorkspaceTheme> = (input: { theme: T }) => Promise<{ success: true } | { success: false; error: string }>;

/**
 * A theme picker's state: the saved choice (from the session), choosing a new one, and the save in between. `save` is the server
 * action for the login's kind (setTheme for agency staff, setInterpreterTheme for interpreters). Choosing paints immediately, saves,
 * then refreshes the session so the saved value is what every page load starts from. If the save fails the previous theme is
 * painted back and the reason is returned.
 */
export function useThemeChoice<T extends WorkspaceTheme>(save: Save<T>) {
  const { data: session, update } = useSession();
  const router = useRouter();
  const saved: WorkspaceTheme = session?.user?.theme ?? DEFAULT_THEME;
  const [choosing, setChoosing] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = useCallback(
    async (next: T) => {
      const current = choosing ?? saved;
      if (next === current) return;
      setError(null);
      setChoosing(next);
      paint(next);
      try {
        const result = await save({ theme: next });
        if (!result.success) {
          paint(current);
          setError(result.error);
          return;
        }
        await update();
        router.refresh();
      } catch {
        paint(current);
        setError("The theme couldn't be saved. Try again in a moment.");
      } finally {
        setChoosing(null);
      }
    },
    [choosing, saved, save, update, router],
  );

  return { selected: (choosing ?? saved) as WorkspaceTheme, saving: choosing !== null, error, choose };
}
