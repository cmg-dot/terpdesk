"use client";

import { useId, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { resolveTravelCheck } from "@/app/actions/travelCheck";
import { clockText } from "@/lib/travelCheck";
import type { TravelCheck } from "@/lib/travelCheck";
import { totalTravelMinutes } from "@/lib/travelWindows";
import type { ServiceRecord } from "@/utils/hoursReviewRecords";

const PRIMARY = "rounded-full bg-[var(--forest-bright)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--forest-bright-hover)] disabled:cursor-not-allowed disabled:opacity-60";
const SECONDARY = "rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60";
const INPUT = "rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-[var(--ink)] focus:border-[var(--forest)] focus:outline-none focus:ring-2 focus:ring-[rgb(var(--forest-rgb)/0.3)]";

/** One leg to check: the times as written, the likely correction prefilled, and Save travel / Leave it out. */
function CheckRow({ check, index, record, onUpdate }: { check: TravelCheck; index: number; record: ServiceRecord; onUpdate: (r: ServiceRecord) => void }) {
  const id = useId();
  const [start, setStart] = useState(check.suggestion?.start ?? check.writtenStart);
  const [end, setEnd] = useState(check.suggestion?.end ?? check.writtenEnd);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(action: "save" | "dismiss") {
    if (!record.timesheetId) return;
    setBusy(true);
    setError(null);
    const result = await resolveTravelCheck(action === "save" ? { requestId: record.appointmentId, timesheetId: record.timesheetId, index, action, start, end } : { requestId: record.appointmentId, timesheetId: record.timesheetId, index, action });
    setBusy(false);
    if (!result.success) {
      setError(result.error);
      return;
    }
    onUpdate({
      ...record,
      travelWindows: result.travelWindows.length > 0 ? result.travelWindows : record.travelWindows,
      reportedTravelMinutes: result.travelWindows.length > 0 ? totalTravelMinutes(result.travelWindows) : record.reportedTravelMinutes,
      travelChecks: result.travelChecks.length > 0 ? result.travelChecks : undefined,
    });
  }

  return (
    <li className="rounded-xl border border-amber-200 bg-white p-3" data-travel-check={index}>
      <p className="text-sm text-[var(--ink)]">
        The report says <strong className="whitespace-nowrap">{clockText(check.writtenStart)} to {clockText(check.writtenEnd)}</strong>, which cannot be one trip.
        {check.suggestion ? (
          <> Likely: <strong className="whitespace-nowrap">{clockText(check.suggestion.start)} to {clockText(check.suggestion.end)}</strong>.</>
        ) : (
          <> Enter the right times, or leave this leg out.</>
        )}
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-gray-700" htmlFor={`${id}-start`}>
          Travel start
          <input id={`${id}-start`} type="time" value={start} onChange={(e) => setStart(e.target.value)} className={INPUT} disabled={busy} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-gray-700" htmlFor={`${id}-end`}>
          Travel end
          <input id={`${id}-end`} type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={INPUT} disabled={busy} />
        </label>
        <button type="button" className={PRIMARY} disabled={busy || !start || !end} onClick={() => decide("save")}>
          Save travel
        </button>
        <button type="button" className={SECONDARY} disabled={busy} onClick={() => decide("dismiss")}>
          Leave it out
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}

/**
 * "Check travel times": travel legs on the state's hours report whose AM/PM cannot be right (lib/travelCheck.ts). Nothing counts as
 * travel until staff save it here. Shown above the record's details while any are open.
 */
export function TravelCheckPanel({ record, onUpdate }: { record: ServiceRecord; onUpdate: (r: ServiceRecord) => void }) {
  const checks = record.travelChecks ?? [];
  if (checks.length === 0 || !record.timesheetId) return null;
  return (
    <section className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="Check travel times" data-travel-checks="">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-amber-900">
        <TriangleAlert className="h-4 w-4" aria-hidden="true" />
        Check travel times
      </h3>
      <p className="mt-1 text-sm text-amber-900">Not counted as travel until you save it. The state&apos;s report is left as it is.</p>
      <ul className="mt-3 space-y-3">
        {checks.map((check, index) => (
          <CheckRow key={`${record.timesheetId}-${index}-${check.writtenStart}-${check.writtenEnd}`} check={check} index={index} record={record} onUpdate={onUpdate} />
        ))}
      </ul>
    </section>
  );
}
