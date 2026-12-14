"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { ProView } from "@/lib/subscription/entitlement";

/**
 * Where the signed-in interpreter stands with Interpreter Pro, handed down by the page that holds a Pro screen so the add and edit
 * controls deep inside it can step aside without every list and card passing a prop along. It only changes what is shown: the server
 * refuses the writes either way. No provider means "not locked".
 */
const ProContext = createContext<ProView | null>(null);

export function ProProvider({ pro, children }: { pro: ProView; children?: ReactNode }) {
  return <ProContext.Provider value={pro}>{children}</ProContext.Provider>;
}

export const usePro = (): ProView | null => useContext(ProContext);

/** True only when Pro is switched on and this interpreter has no trialing or paid subscription. */
export const lockedOf = (pro: ProView | null): boolean => Boolean(pro && pro.enforced && !pro.canUsePro);

export const useProLocked = (): boolean => lockedOf(usePro());
