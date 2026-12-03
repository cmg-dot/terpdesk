import { subscriptionConfig } from "@/lib/subscription/config";
import { PRO_LOCK_MESSAGE } from "@/lib/subscription/copy";
import { OPEN_ENTITLEMENT, entitlementOf, proViewOf } from "@/lib/subscription/entitlement";
import type { Entitlement, ProView } from "@/lib/subscription/entitlement";
import { readEntitlementFacts } from "@/lib/subscription/store";
import { isMissingTable } from "@/lib/availability/personalJobConflict";
import { logError } from "@/lib/logError";

/**
 * Who has Interpreter Pro, as the rest of the app asks it. It FAILS OPEN: Pro not switched on, or a read that goes wrong, both answer
 * "allowed", so a payer is never locked out by a database blip. Only a clean read of "trial over, nothing paid" says no.
 */
export async function getInterpreterEntitlement(interpreterId: string, now: Date = new Date()): Promise<Entitlement> {
  const config = subscriptionConfig();
  if (!config) return OPEN_ENTITLEMENT;
  try {
    return entitlementOf(await readEntitlementFacts(interpreterId), now, config);
  } catch (err) {
    // No table yet (migration 0021 not applied) is expected and means open; anything else is logged, and also opens.
    if (!isMissingTable(err)) logError("subscription.entitlement", err);
    return OPEN_ENTITLEMENT;
  }
}

/** The browser-safe answer for a screen. */
export async function getProView(interpreterId: string, now: Date = new Date()): Promise<ProView> {
  const entitlement = await getInterpreterEntitlement(interpreterId, now);
  return proViewOf(entitlement, entitlement.state !== "off", now);
}

/** null when the interpreter may use Pro; otherwise the sentence a blocked write returns. */
export async function proLockMessage(interpreterId: string): Promise<string | null> {
  return (await getInterpreterEntitlement(interpreterId)).canUsePro ? null : PRO_LOCK_MESSAGE;
}
