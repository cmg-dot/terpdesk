"use server";

import { AGENCY_ACCENTS } from "@/lib/appearance";
import type { AgencyAccent } from "@/lib/appearance";
import { saveAppearance } from "@/lib/saveAppearance";
import type { SaveAppearanceResult } from "@/lib/saveAppearance";

/** Saves the signed-in agency login's accent (ASL Professionals, Forest Teal, Ocean Slate, Warm Sage) and mode. See lib/saveAppearance.ts. */
export async function setAgencyAppearance(input: unknown): Promise<SaveAppearanceResult<AgencyAccent>> {
  return saveAppearance("agency", AGENCY_ACCENTS, input);
}
