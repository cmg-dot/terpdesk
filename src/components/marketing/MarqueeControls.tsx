"use client";

import { useEffect, useState } from "react";

/** Each tap or click flips the gallery between paused and playing; the first one pauses it. */
export const nextPaused = (current: string | null): "true" | "false" => (current === "true" ? "false" : "true");

/** The keys that act like a tap on a focused track. */
export const isToggleKey = (key: string): boolean => key === "Enter" || key === " ";

/**
 * Tap or click a screen in the gallery to pause its motion, again to resume (no separate button). Once the page has loaded its script this
 * listens on each track itself (a phone does not send a tap to a distant ancestor), marks the tracks armed (the CSS shows a pointer),
 * adds the instruction to each track's name for screen readers, and says "Motion paused." or "Motion playing." in a polite status. With
 * scripts off nothing changes: the tracks still pause under a mouse and on keyboard focus, by CSS. Reduced motion has no moving tracks.
 */
export function MarqueeControls({ targetId, hint, paused: pausedText, playing: playingText }: { targetId: string; hint: string; paused: string; playing: string }) {
  const [paused, setPaused] = useState<boolean | null>(null);
  useEffect(() => {
    const root = document.getElementById(targetId);
    if (!root) return;
    const toggle = () => {
      const next = nextPaused(root.getAttribute("data-paused"));
      root.setAttribute("data-paused", next);
      setPaused(next === "true");
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.target !== e.currentTarget || !isToggleKey(e.key)) return;
      e.preventDefault();
      toggle();
    };
    const tracks = Array.from(root.querySelectorAll<HTMLElement>(".marquee"));
    const labels = tracks.map((t) => t.getAttribute("aria-label") ?? "");
    tracks.forEach((t, i) => {
      t.addEventListener("click", toggle);
      t.addEventListener("keydown", onKey);
      t.dataset.armed = "true";
      t.setAttribute("aria-label", `${labels[i]}. ${hint}`);
    });
    return () => {
      tracks.forEach((t, i) => {
        t.removeEventListener("click", toggle);
        t.removeEventListener("keydown", onKey);
        delete t.dataset.armed;
        t.setAttribute("aria-label", labels[i]);
      });
      root.removeAttribute("data-paused");
    };
  }, [targetId, hint]);
  return <span role="status" className="sr-only">{paused === null ? "" : paused ? pausedText : playingText}</span>;
}
