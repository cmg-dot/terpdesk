"use server";

import { requireInterpreter } from "@/lib/auth/guards";
import { OPEN_ENTITLEMENT, proViewOf } from "@/lib/subscription/entitlement";
import type { ProView } from "@/lib/subscription/entitlement";
import { getProView } from "@/lib/subscription/service";

/**
 * Where the signed-in interpreter stands with Interpreter Pro, for the screens that show a notice or lock their add and edit controls.
 * It only tells the browser the answer (the server refuses the writes either way). Anyone who is not a linked interpreter, or any trouble
 * reading, gets the open view.
 */
export async function getMyProView(): Promise<ProView> {
  try {
    const { interpreterId } = await requireInterpreter();
    return await getProView(interpreterId);
  } catch {
    return proViewOf(OPEN_ENTITLEMENT, false, new Date());
  }
}
