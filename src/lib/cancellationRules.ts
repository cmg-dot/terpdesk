import { DEFAULT_AGENCY_ID } from "@/lib/agency";
import { loadBillingSetup } from "@/lib/billing/store";
import { DEFAULT_CANCELLATION_RULES } from "@/lib/interpreterCancellation";
import type { CancellationRules } from "@/lib/interpreterCancellation";

/**
 * The agency's notice rule and holidays when billing is set up; the standard ones when it is not (production until 0013). Never throws.
 * Its own module so the cancellation itself (cancelJob.ts) can read it without importing the form's gate. SERVER ONLY.
 */
export async function loadCancellationRules(): Promise<CancellationRules> {
  try {
    const setup = await loadBillingSetup(DEFAULT_AGENCY_ID);
    return setup.ready ? { settings: setup.settings, holidays: setup.holidays.map((h) => h.date) } : DEFAULT_CANCELLATION_RULES;
  } catch {
    return DEFAULT_CANCELLATION_RULES;
  }
}
