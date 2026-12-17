"use client";

import { useId } from "react";

export interface StaffTravelValue {
  travel: "" | "yes" | "no";
  travelHours: string;
  travelMinutes: string;
}

export const EMPTY_STAFF_TRAVEL: StaffTravelValue = { travel: "", travelHours: "", travelMinutes: "" };

const INPUT = "w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-[var(--ink)] outline-none focus:ring-2 focus:ring-[rgb(var(--forest-rgb)/0.2)]";

/**
 * Directly assign and Auto-book on an ODHH in-person or hybrid job: the interpreter's travel time, asked the way the interpreter's own
 * accept dialog asks it (AcceptOfferDialog). Optional here: left blank, nothing is recorded. The server checks it (staffTravelColumns).
 */
export function StaffTravelField({ value, onChange }: { value: StaffTravelValue; onChange: (next: StaffTravelValue) => void }) {
  const name = useId();
  return (
    <fieldset className="mt-3 space-y-2" data-staff-travel="">
      <legend className="text-sm font-medium text-[var(--ink)]">
        Travel time <span className="font-normal text-[var(--sage)]">(optional) Does the interpreter need travel time?</span>
      </legend>
      <div className="flex gap-2">
        {(["yes", "no"] as const).map((choice) => (
          <label key={choice} className={`flex-1 cursor-pointer rounded-xl border px-3 py-2 text-center text-sm ${value.travel === choice ? "border-[var(--forest)] bg-[var(--tint)] font-semibold text-[var(--forest)]" : "border-gray-200 text-gray-700"}`}>
            <input type="radio" name={name} value={choice} checked={value.travel === choice} onChange={() => onChange({ ...value, travel: choice })} className="sr-only" />
            {choice === "yes" ? "Yes" : "No"}
          </label>
        ))}
      </div>
      {value.travel === "yes" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-[var(--sage)]">Hours
            <input inputMode="numeric" value={value.travelHours} onChange={(e) => onChange({ ...value, travelHours: e.target.value })} className={INPUT} aria-label="Travel hours" />
          </label>
          <label className="text-xs text-[var(--sage)]">Minutes
            <input inputMode="numeric" value={value.travelMinutes} onChange={(e) => onChange({ ...value, travelMinutes: e.target.value })} className={INPUT} aria-label="Travel minutes" />
          </label>
        </div>
      )}
      {value.travel && (
        <button type="button" onClick={() => onChange(EMPTY_STAFF_TRAVEL)} className="text-xs font-medium text-[var(--forest)] underline underline-offset-2">
          Clear travel answer
        </button>
      )}
    </fieldset>
  );
}

/** What the server action takes: nothing when the question was left blank. */
export const staffTravelInput = (value: StaffTravelValue) =>
  value.travel ? { travel: value.travel, travelHours: value.travelHours, travelMinutes: value.travelMinutes } : undefined;
