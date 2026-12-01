import type { AvailabilityExceptionInput, AvailabilityRuleInput } from "@/lib/availability/types";

/**
 * What the weekly-hours form may send. Until the saved availability has loaded it holds placeholders (no hours, and the time zone the
 * page started with), and saving them would overwrite the real ones. Pure: the browser uses it, and so do the tests.
 */

interface FormState {
  timeZone: string;
  rules: readonly AvailabilityRuleInput[];
  exceptions: readonly (AvailabilityExceptionInput & { id?: string })[];
}

export interface WeeklySave {
  interpreterId: string;
  timeZone: string;
  rules: AvailabilityRuleInput[];
  exceptions: AvailabilityExceptionInput[];
}

/** The save to send, or null unless the form is showing this interpreter's loaded availability (`loadedFor`). */
export function weeklySave(loadedFor: string | null, interpreterId: string, form: FormState): WeeklySave | null {
  if (loadedFor !== interpreterId) return null;
  return {
    interpreterId,
    timeZone: form.timeZone,
    rules: [...form.rules],
    exceptions: form.exceptions.map((e) => ({ date: e.date, available: e.available, startMinute: e.startMinute, endMinute: e.endMinute })),
  };
}
