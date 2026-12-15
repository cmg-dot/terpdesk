"use server";

import { INTERPRETER_ACCENTS } from "@/lib/appearance";
import type { InterpreterAccent } from "@/lib/appearance";
import { saveAppearance } from "@/lib/saveAppearance";
import type { SaveAppearanceResult } from "@/lib/saveAppearance";

/** Saves the signed-in interpreter's accent (Forest Teal, Ocean Slate, Warm Sage, Plum) and mode. See lib/saveAppearance.ts. */
export async function setInterpreterAppearance(input: unknown): Promise<SaveAppearanceResult<InterpreterAccent>> {
  return saveAppearance("interpreter", INTERPRETER_ACCENTS, input);
}
