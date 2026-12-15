"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import type { Appearance } from "@/lib/appearance";

/** Paints an appearance at once on the attributes the root layout sets; the head script follows data-mode into data-scheme. */
const paint = ({ accent, mode }: Appearance) => {
  const root = document.documentElement;
  root.dataset.accent = accent;
  root.dataset.mode = mode;
  // ASL Professionals is a whole agency theme (palette and logo), keyed by data-theme; every other accent sits on the neutral one.
  root.dataset.theme = accent === "asl" ? "asl_professionals" : "default";
};

type Save = (input: Appearance) => Promise<{ success: true } | { success: false; error: string }>;

/**
 * A login's accent and mode: the saved choice, changing either, and the save in between. `saved` comes from the server page (the same
 * value the root layout painted), not from the browser's copy of the session: the idle "still here" ping returns a session without a
 * database read, so that copy can lag behind. A change paints immediately, saves through `save` (the role's action), then refreshes the
 * session and the page so the next load starts from it (painted on the server, no flash). A failed save paints the previous appearance
 * back and returns the reason.
 */
export function useAppearance(saved: Appearance, save: Save) {
  const { update } = useSession();
  const router = useRouter();
  const [pending, setPending] = useState<Appearance | null>(null);
  // The last choice saved here, shown until the refreshed page brings it back as `saved`.
  const [committed, setCommitted] = useState<Appearance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const current = pending ?? committed ?? saved;

  const choose = useCallback(
    async (change: Partial<Appearance>) => {
      const next = { ...current, ...change };
      if (next.accent === current.accent && next.mode === current.mode) return;
      setError(null);
      setPending(next);
      paint(next);
      try {
        const result = await save(next);
        if (!result.success) {
          paint(current);
          setError(result.error);
          return;
        }
        setCommitted(next);
        await update();
        router.refresh();
      } catch {
        paint(current);
        setError("Your appearance couldn't be saved. Try again in a moment.");
      } finally {
        setPending(null);
      }
    },
    [current, save, update, router],
  );

  return { appearance: current, saving: pending !== null, error, choose };
}
