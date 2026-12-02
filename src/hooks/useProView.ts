"use client";

import { useEffect, useState } from "react";
import { getMyProView } from "@/app/actions/subscription";
import type { ProView } from "@/lib/subscription/entitlement";

/**
 * The signed-in interpreter's Interpreter Pro view, for a card that loads its own data (the Calendar page's two cards). `null` while it
 * loads, and if it cannot be read: that counts as unlocked, because the server refuses the writes anyway.
 */
export function useProView(): ProView | null {
  const [pro, setPro] = useState<ProView | null>(null);
  useEffect(() => {
    let alive = true;
    getMyProView().then((next) => alive && setPro(next), () => undefined);
    return () => {
      alive = false;
    };
  }, []);
  return pro;
}
