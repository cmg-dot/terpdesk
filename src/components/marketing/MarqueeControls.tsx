"use client";

import { useState } from "react";
import { useArmed } from "@/components/marketing/useArmed";

/**
 * The gallery's pause button: it marks the gallery paused (the CSS stops the tracks) and flips its own label. It only appears once the page has
 * loaded its script, so with scripts off there is no button that does nothing (the tracks still move, and pause on hover and focus, by CSS).
 * Under reduced motion the tracks do not move and the stylesheet hides this button.
 */
export function MarqueeControls({ targetId, pause, play }: { targetId: string; pause: string; play: string }) {
  const armed = useArmed();
  const [paused, setPaused] = useState(false);
  if (!armed) return null;
  return (
    <button
      type="button"
      onClick={() => {
        const next = !paused;
        setPaused(next);
        document.getElementById(targetId)?.setAttribute("data-paused", String(next));
      }}
      className="marquee-controls inline-flex min-h-11 items-center rounded-full border border-[var(--banner-edge)] bg-white px-5 text-sm font-medium text-[var(--forest)] hover:bg-[var(--tint)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--forest)]"
    >
      {paused ? play : pause}
    </button>
  );
}
