"use client";

import { useEffect, useState } from "react";
import { parseSetAside } from "@/lib/summary/setAside";

/** Where this browser remembers the set-aside percentage. Only this browser: a phone and a laptop each keep their own. */
export const SET_ASIDE_KEY = "terpdesk.setAsidePercent";

/** The stored text, or "" when there is none or storage is blocked (a private window): then it is simply not remembered. */
export function readStored(storage: Storage | undefined): string {
  try {
    return storage?.getItem(SET_ASIDE_KEY) ?? "";
  } catch {
    return "";
  }
}

/** Saves a valid percentage, forgets an empty one, and leaves the last valid value in place for anything else (a reload never opens on an error). */
export function writeStored(storage: Storage | undefined, text: string): void {
  try {
    const parsed = parseSetAside(text);
    if (!parsed.ok) return;
    if (parsed.basisPoints === null) storage?.removeItem(SET_ASIDE_KEY);
    else storage?.setItem(SET_ASIDE_KEY, text.trim());
  } catch {
    // Blocked storage: nothing to remember it in.
  }
}

const browserStorage = (): Storage | undefined => {
  try {
    return typeof window === "undefined" ? undefined : window.localStorage;
  } catch {
    return undefined;
  }
};

/** The set-aside field's text: read after the first render (so the server and browser draw the same page), written on every change. */
export function useSetAsidePercent(): { text: string; setText: (text: string) => void } {
  const [text, setTextState] = useState("");
  useEffect(() => setTextState(readStored(browserStorage())), []);
  const setText = (next: string): void => {
    setTextState(next);
    writeStored(browserStorage(), next);
  };
  return { text, setText };
}
