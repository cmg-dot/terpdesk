import { CheckCircle2 } from "lucide-react";
import { formatCents } from "@/lib/billing/money";
import { hoursLabel, personalJobWhen } from "@/lib/personalJobs";
import type { PersonalJobView } from "@/lib/personalJobs";

interface Props {
  job: PersonalJobView;
  checked: boolean;
  locked: boolean;
  signed: boolean;
  /** What it would be worth under the chosen payer; undefined when there is no payer rate to price it. */
  amountCents: number | undefined;
  onToggle: () => void;
}

/** One job to tick: its label first when it has one (the name the interpreter gave it), then when, then what was worked and whether it is signed off. */
export function DraftJobRow({ job, checked, locked, signed, amountCents, onToggle }: Props) {
  const when = personalJobWhen(job);
  return (
    // tabIndex -1: after Show more focus can land on the row itself when its checkbox is disabled (Pro has lapsed).
    <li data-job-row={job.id} tabIndex={-1} className="rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--forest)]/40">
      <label className={`flex cursor-pointer items-start gap-3 rounded-2xl border bg-white p-3 transition-colors sm:p-4 ${checked ? "border-[var(--forest)]" : "border-[var(--banner-edge)] hover:bg-[var(--surface)]"}`}>
        <input type="checkbox" checked={checked} disabled={locked} onChange={onToggle} className="mt-1 h-5 w-5 shrink-0 accent-[var(--forest)]" />
        <span className="min-w-0 flex-1">
          {job.label ? (
            <>
              <span data-job-label="" className="block break-words text-[14px] font-medium text-[var(--ink)]">{job.label}</span>
              <span className="mt-0.5 block break-words text-[13px] text-[var(--ink)]">{when}</span>
            </>
          ) : (
            <span className="block break-words text-[14px] font-medium text-[var(--ink)]">{when}</span>
          )}
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-[var(--sage)]">
            <span>{[job.setting, `${hoursLabel(job.workedMinutes)} worked`, job.countedMiles !== null ? `${job.countedMiles.toFixed(1)} mi` : ""].filter(Boolean).join(" · ")}</span>
            {signed && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Signed off
              </span>
            )}
          </span>
        </span>
        {amountCents !== undefined && <span className={`shrink-0 text-[14px] font-semibold ${checked ? "text-[var(--ink)]" : "text-[var(--sage)]"}`}>{formatCents(amountCents)}</span>}
      </label>
    </li>
  );
}
